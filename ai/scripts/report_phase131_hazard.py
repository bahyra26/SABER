"""Evidence report and human annotation queue for the stopped recovery experiment."""
import csv
import json
from collections import Counter
import numpy as np
from PIL import Image,ImageDraw
from phase131_hazard import AI,OLD,OUT,read,save,budget,freeze_check,validate_development,sheets
from build_benchmark_protection import ProtectedBenchmarkMatcher


def pct(value):return 'not measured' if value is None else f'{100*value:.2f}%'


def table(headers,rows):
    return '\n'.join(['| '+' | '.join(headers)+' |','| '+' | '.join(['---']*len(headers))+' |',
                      *['| '+' | '.join(map(str,row))+' |' for row in rows]])


def report():
    freeze_check()
    candidates=read(OUT/'development_annotation_candidates.json');guard=read(OUT/'protected_regressions_manifest.json')
    validate_development(candidates,guard)
    probes=read(OUT/'development_probe_completed.json');geometry=read(OUT/'annotation_preprocess_audit.json')
    background=read(OUT/'background_sensitivity.json');architecture=read(OUT/'architecture_audit.json')
    head_audit=read(OUT/'head_selection_audit.json');letterbox_audit=read(OUT/'letterbox_variant_audit.json')
    previous=read(OLD/'candidate_metrics.json');base=read(OLD/'baseline_fixed_policy_metrics.json')
    original=read(OLD/'research_manifest.json');availability=read(OUT/'annotation_availability.json')
    reviewed_tags={
      'screen-0557':['multiple_visible_cells'], 'screen-0568':['nonwhite_tabletop','multiple_packs'],
      'screen-0575':['multiple_visible_cells'],'screen-0577':['multiple_visible_cells'],
      'screen-0588':['multiple_visible_cells'],'screen-0605':['multiple_visible_cells'],
      'screen-0609':['multiple_visible_cells'],'screen-0627':['cluttered_many_cells','occlusion_review_needed'],
      'screen-0632':['nonwhite_background','used_appearance'], 'screen-0635':['multiple_visible_cells'],
      'screen-0774':['multiple_visible_cells','nonwhite_background'],
      'screen-0798':['multiple_visible_cells'],'screen-0805':['multiple_visible_cells'],
      'screen-0807':['multiple_visible_cells'],'screen-0956':['multiple_visible_cells'],
      'screen-0960':['cluttered_many_cells','occlusion_review_needed'],
      'screen-0967':['nonwhite_floor_background'],'screen-0970':['nonwhite_background'],
      'screen-0974':['nonwhite_background','multiple_visible_cells'],
      'screen-1184':['multiple_visible_cells'],'screen-1195':['multiple_visible_cells']}
    queue=[]
    for r in candidates:
        short=r['image_id'].replace('screenv1-','');tags=reviewed_tags.get(short,[])
        queue.append({'image_id':r['image_id'],'file_path':r['file_path'],'sha256':r['processed_sha256'],
          'priority':'P0' if tags else 'P1','candidate_role':'image_label_positive_requires_scope_and_bbox_review',
          'source_label':r['original_label'],'agent_visual_tags':'|'.join(tags),
          'low_resolution_max_side_le_200':max(r['width'],r['height'])<=200,
          'width':r['width'],'height':r['height'],'license_id':r['license_id'],
          'source_url':r['source_url'],'original_split':r['split'],'future_split':'unassigned',
          'contains_visible_battery':'unreviewed','target_scope_decision':'pending','annotation_file':'',
          'box_count':'','capture_or_object_group':'','occlusion':'','battery_subtype':'',
          'mixed_material_scene':'unreviewed','annotator':'','reviewer':'','reviewed_at':'',
          'human_verified':False,'reviewer_decision':'pending'})
    matcher=ProtectedBenchmarkMatcher(guard)
    controls=[];blocked_controls=[]
    for r in original:
        if r['split']!='train' or r['objects']:continue
        match=matcher.match(raw_sha256=r['raw_sha256'],processed_sha256=r['processed_sha256'],
                            fingerprints=r['fingerprints'],capture_group=r.get('capture_group'))
        if match:blocked_controls.append({'image_id':r['image_id'],'reason':match})
        else:controls.append(r)
    save('control_benchmark_exclusions.json',blocked_controls)
    for r in controls:
        if r['processed_sha256'] in {x['sha256'] for x in guard['records']}:continue
        queue.append({'image_id':r['image_id'],'file_path':r['file_path'],'sha256':r['processed_sha256'],
          'priority':'P0' if r['objective']=='unknown_object_screening' else 'P1',
          'candidate_role':'negative_candidate_requires_exhaustive_visible_battery_review',
          'source_label':r['original_label'],'agent_visual_tags':'','low_resolution_max_side_le_200':'unassessed',
          'width':r['width'],'height':r['height'],'license_id':r['license_id'],'source_url':r['source_url'],
          'original_split':'train','future_split':'unassigned','contains_visible_battery':'unreviewed',
          'target_scope_decision':'pending','annotation_file':'','box_count':'','capture_or_object_group':'',
          'occlusion':'','battery_subtype':'','mixed_material_scene':'unreviewed',
          'annotator':'','reviewer':'','reviewed_at':'','human_verified':False,'reviewer_decision':'pending'})
    queue.sort(key=lambda r:(r['priority'],r['candidate_role'],r['image_id']))
    positive_index={r['image_id']:i for i,r in enumerate(candidates)}
    control_index={r['image_id']:i for i,r in enumerate(controls)}
    for r in queue:
        is_positive=r['image_id'] in positive_index
        index=(positive_index if is_positive else control_index)[r['image_id']]
        r['contact_sheet']=f"{'annotation-queue' if is_positive else 'negative-review'}-{index//30+1:02d}.jpg"
        r['sheet_cell_zero_based']=index%30
    with (OUT/'human_annotation_queue.csv').open('w',encoding='utf-8',newline='') as stream:
        writer=csv.DictWriter(stream,fieldnames=list(queue[0]));writer.writeheader();writer.writerows(queue)
    save('negative_review_candidates.json',[dict(r,object_boxes=None,human_verified=False,reviewer_decision='pending') for r in controls])
    sheets(controls,'negative-review')
    byid={r['image_id']:r for r in candidates+controls}
    priority=[byid[r['image_id']] for r in queue if r['priority']=='P0']
    save('priority_review_index.json',priority);sheets(priority,'priority-review')
    save('fresh_independent_test_manifest.json',{'images':[],'available':False,'reason':'No unused cross-domain source with reliable battery boxes.'})
    save('annotation_requirements.json',{'status':'planned collection targets, not existing measurements or universal accuracy guarantees',
       'positive_images':{'train':200,'validation':50,'fresh_test':100},
       'battery_negative_images':{'train':100,'validation':50,'fresh_test':50},
       'small_battery_positive_images':{'train':40,'validation':10,'fresh_test':20},
       'mixed_material_positive_images':{'train':40,'validation':10,'fresh_test':20},
       'source_policy':'At least two independently documented non-conveyor development capture/source families; fresh test from another source family. Physical objects/capture sequences cannot cross splits.',
       'annotation_policy':'Box every supported visible battery; record subtype, occlusion, mixed material, capture/object group, resolution and source rights. Enclosed power banks and hidden batteries require explicit target-scope decisions, not imagined internal boxes. Human reviewer must check object completeness and negative images.',
       'small_definition':'Box area <32^2 after proportional 640px letterboxing; image resolution alone is not a small-object label.',
       'negative_policy':'Paper/carton, textile, wood, plastic, organic; cans, cylindrical containers, tools and battery lookalikes. Empty labels require explicit completed battery-absence review; unannotated does not mean negative.',
       'protected_policy':'Never annotate locked images into new train/validation. Prior results remain regression-only.',
       'license_policy':'Existing web-source candidates are research-only with unresolved rights; deployment needs rights-cleared images and expert review.'})
    dense_probes=probes['images'];legacy=[r for r in dense_probes if r['source']=='safety_screening_v1'];rb=[r for r in dense_probes if r['source']=='recybat24']
    summary={'hypotheses':{
       'preprocessing_error':'No explanatory fault found: manual RGB/letterbox tensors equal predictor tensors, EXIF orientation=1 in all 440 legacy development images, and RecyBat dataset pixels equal inference pixels.',
       'output_or_nms_error':'No explanatory fault found: actual head nc=1, dense (1,5,8400), class ID 0; low confidence exists before NMS; NMS preserves maximum score when above 0.001.',
       'annotation_conversion_error':'No explanatory geometry fault found in 1240 roundtrips; source annotations and single-class mapping remain consistent.',
       'domain_context_mismatch':'Supported: all 6 original RecyBat development examples detected; same battery pixels/position/size on flat backgrounds produce 0/6 detections per background. Legacy development examples have near-zero pre-NMS confidence.'},
       'legacy_development_n':len(legacy),'legacy_development_detected':sum(r['frozen_threshold_detected'] for r in legacy),
       'legacy_raw_score_range':[min(r['raw_max_confidence'] for r in legacy),max(r['raw_max_confidence'] for r in legacy)],
       'legacy_without_proposals_above_0001':sum(r['proposals_above_0001']==0 for r in legacy),
       'recybat_development_n':len(rb),'recybat_development_detected':sum(r['frozen_threshold_detected'] for r in rb),
       'causal_limit':'Synthetic flat-background replacement changes context and creates rectangular boundaries. It supports context sensitivity, not a complete causal attribution or field performance estimate.',
       'inference_correction_needed':False,'training_runs_executed':0,'recovery_training_ready':False,
       'recommendation':'Abandon current candidate for deployment; retain immutable research checkpoint. Continue declarations and admin review. No automatic second recovery attempt.'}
    save('root_cause_summary.json',summary)
    domain={}
    hazard=read(OLD/'unified_annotation_inventory.json')
    for name,rows in [('legacy_nonbenchmark',candidates),('recybat_source',[r for r in hazard if r['dataset_id']=='recybat24'])]:
        sizes=[];white=[];brightness=[]
        for r in rows:
            with Image.open(AI/r['file_path']) as image:
                a=np.asarray(image.convert('RGB'));sizes.append([image.width,image.height])
                border=np.concatenate((a[:8].reshape(-1,3),a[-8:].reshape(-1,3),a[:,:8].reshape(-1,3),a[:,-8:].reshape(-1,3)))
                white.append(float((border.min(1)>245).mean()));brightness.append(float(border.mean()))
        domain[name]={'images':len(rows),'min_dimensions':np.min(sizes,axis=0).tolist(),
              'max_dimensions':np.max(sizes,axis=0).tolist(),'median_dimensions':np.median(sizes,axis=0).tolist(),
              'mean_white_border_fraction':float(np.mean(white)),'mean_border_intensity_0_255':float(np.mean(brightness)),
              'border_measurement_limit':'Border pixels are a context proxy, not segmentation or a verified background label.'}
    save('domain_statistics.json',domain)
    canvas=Image.new('RGB',(1500,1320),'white');pen=ImageDraw.Draw(canvas)
    for i,r in enumerate(dense_probes):
        image=Image.open(AI/r['file_path']).convert('RGB');draw=ImageDraw.Draw(image)
        top=r['raw_top5_original_xyxy_conf_class'][0]
        x0,y0,x1,y1=top[:4]
        draw.rectangle((max(0,x0),max(0,y0),min(image.width-1,max(x0+1,x1)),min(image.height-1,max(y0+1,y1))),outline='red',width=2)
        image.thumbnail((295,180));x,y=(i%5)*300,(i//5)*220;canvas.paste(image,(x,y))
        pen.text((x+2,y+181),r['image_id'],fill='black');pen.text((x+2,y+198),f"RAW UNVERIFIED score={r['raw_max_confidence']:.6f}",fill='black')
    canvas.save(OUT/'raw_development_predictions.jpg',quality=88)
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    variants=['original','flat_white_background','flat_gray_background'];ids=list(dict.fromkeys(r['image_id'] for r in background))
    fig,ax=plt.subplots(figsize=(10,4.5),layout='constrained');x=np.arange(len(ids))
    for k,v in enumerate(variants):ax.bar(x+(k-1)*0.25,[next(r['max_confidence'] for r in background if r['image_id']==i and r['variant']==v) for i in ids],0.25,label=v.replace('_',' '))
    ax.axhline(probes['selected_threshold_unchanged'],color='black',linestyle='--',label='Frozen Phase 13 threshold')
    ax.set_xticks(x,[i.replace('recybat24-','') for i in ids]);ax.set_ylabel('Maximum battery confidence');ax.set_xlabel('Development RecyBat image ID')
    ax.set_title('Same battery pixels and position; synthetic background changed');ax.legend(fontsize=8);ax.set_ylim(0,1)
    fig.savefig(OUT/'background_sensitivity.png',dpi=160);plt.close(fig)
    storage=budget();save('storage_usage.json',storage)
    historical=[['RecyBat test (now regression)',182,'0/182',f"{previous['primary']['tp']}/182",'Image-level source proxy'],
                ['Old-source battery products (regression)',93,'93/93','0/93','Image-level source proxy'],
                ['TACO batteries (regression)',2,'0/2','0/2','Both explicitly annotated batteries missed']]
    text=[
    '# SABER AI Phase 13.1: cross-domain hazard detector recovery',
    '**Recovery training is stopped at the annotation-readiness gate. Zero recovery training runs were executed. The failed Phase 13 detector remains inactive and is unsuitable for deployment.** The evidence supports severe source/context sensitivity; no explanatory RGB, EXIF, box-conversion, class-output or NMS implementation error was found in the audited paths. Independent generalization remains unverified.',
    '## Root-cause feedback loop',
    'The minimal live repro uses screenv1-screen-0557: two clearly visible cylindrical cells in an original training-source image, outside all protected benchmark hashes/capture groups/near matches. Command: `ai/.venv/Scripts/python.exe -B ai/scripts/phase131_hazard.py reproduce --image-id screenv1-screen-0557`. It raises the expected assertion `Visible development battery not detected by frozen Phase 13 model`; no detection exceeds 0.001. Raw probing measures maximum confidence about 0.00048053. This is an expected red symptom check, not a passing model-quality test. Development images were inspected before any threshold adjustment, and the threshold was never adjusted.',
    'Four hypotheses were tested: preprocessing mismatch, output/NMS interpretation, annotation geometry, and domain/context mismatch. The repro remains red because the current weights are not recovered; no false claim of a successful fix is made. A second training attempt is not started.',
    '## Implementation audit',
    table(['Component','Evidence and result'],[
       ['Architecture and classes',f"Actual runtime head {architecture['head']}, nc={architecture['nc']}, end2end={architecture['end2end']}, class 0=battery. Runtime output is dense [1,5,8400], not an assumed end-to-end [1,300,6] output."],
       ['Preprocessing','FP32 normalized RGB, proportional 640px letterbox. Manual OpenCV/LetterBox RGB tensors match the actual predictor exactly on all 25 probed images. No classifier center-crop is applied to detector images.'],
       ['EXIF and JPEG readers','All 440 nonbenchmark legacy candidates have EXIF orientation absent/1. PIL and OpenCV decoded RGB match on the probed images. No measured rotation/channel swap explains failure.'],
       ['Dataset/inference compatibility',f"Six original RecyBat dataset images match predictor bytes exactly. CPU/GPU /255 rounding differs by at most {max(r['validation_dataset_vs_predictor_max_error'] for r in geometry['recybat_tensor_checks']):.3g}, one FP32 ULP, not a pixel/color discrepancy. Rectangular validation batching may pad differently; both paths preserve aspect and coordinate scaling."],
       ['Bounding boxes',f"All {geometry['recybat_bbox_roundtrips']} COCO xywh -> normalized center xywh -> pixel xywh roundtrips have maximum error {geometry['maximum_pixel_roundtrip_error']:.3g} px. All source battery subtypes map to detector class 0; provenance/subtypes remain unchanged."],
       ['Confidence/output','The dense head has one probability channel; it is not subjected to a second sigmoid/softmax. All decoded class IDs are zero, so a wrong-class selection is not the failure mode.'],
       ['NMS','This observed checkpoint/backend uses dense predictions and NMS. Whenever raw maximum exceeds 0.001, NMS preserves that maximum within 1e-6. Fifteen of nineteen legacy dev images are already below the input confidence cutoff before NMS.'],
       ['Threshold',f"Frozen Phase 13 threshold {probes['selected_threshold_unchanged']:.8f}; no Phase 13 test, 93-image source regression or TACO regression is used for new tuning. The low raw confidences show a high final threshold alone does not explain the localization failure."],
       ['Evaluation identity','Image IDs/order/paths and weights stay frozen. Raw before-filter boxes are saved as machine predictions, never accepted annotations. No corrected inference candidate is justified by these checks.']]),
    'Probe instrumentation notes: an initial equality assertion was too strict for CPU versus GPU float division; it was replaced by exact uint8 pixel equality plus 1e-7 normalized tolerance. The initial raw evidence is retained. A later console-only missing json import occurred after measurement files and freeze checks completed; the import is corrected and completion validation verifies those files. Neither issue changes model inputs, outputs, thresholds, weights or historical metrics. Phase 13 wrapper-summary and plotting issues remain historical bookkeeping/visualization limitations, not evidence that the detector works cross-domain.',
    f"Additional mode audit: installed Ultralytics selects end2end=(args.nms is False), in both prediction and validation. Saved nms=None therefore consistently selects the dense/NMS branch. The checkpoint retains its one-to-one branch; explicitly setting nms=False produces [1,300,6] native outputs. On these same development images it detects {sum(r['native_detected_at_old_fixed_threshold'] for r in head_audit['development_results'] if r['source']=='safety_screening_v1')}/19 legacy and {sum(r['native_detected_at_old_fixed_threshold'] for r in head_audit['development_results'] if r['source']=='recybat24')}/6 RecyBat images at the old fixed threshold. This is an unretuned branch diagnostic, not a calibrated new candidate; switching branches does not rescue the legacy sample. Future protocols should pin nms=True for the historical dense path or explicitly validate/calibrate the native branch. Single-image rectangular auto-padding versus square 640 retains the same decisions on all 25 probed images: {letterbox_audit['all_decisions_same']}. head_selection_audit.json and letterbox_variant_audit.json retain all scores/shapes. No historical pipeline or benchmark result is overwritten.",
    '## Raw predictions on development images',
    f"Nineteen original legacy training candidates: {summary['legacy_development_detected']}/19 detected at the frozen threshold; raw maximum ranges from {summary['legacy_raw_score_range'][0]:.8f} to {summary['legacy_raw_score_range'][1]:.8f}. Fifteen have no proposal above 0.001; four produce low-confidence proposals. Six RecyBat training examples: {summary['recybat_development_detected']}/6 detected. These are selected development diagnostics, not independent validation accuracy. raw_development_predictions.jpg displays highest raw proposals even when confidence is below filtering; boxes remain unverified. No old-source localization IoU or mAP is invented without boxes.",
    'Agent inspection of the raw gallery also finds highest-scoring legacy proposals on cell ends/terminals, product fragments and empty background rather than complete batteries. Some proposals roughly overlap one visible pack but remain extremely low confidence. Thus the observed modes include low/no confidence and poor localization, not an incorrect class ID. No quantitative old-source localization score is claimed without valid object boxes.',
    '## Background sensitivity experiment',
    'For six nonbenchmark RecyBat development examples (two per subtype), keep pixels inside source battery boxes, position and scale unchanged; replace only surrounding context with flat white or gray. Original detections: 6/6. White background: 0/6. Gray background: 0/6. All object replacements are computed in memory, not saved as training images. background_sensitivity.json and background_sensitivity.png preserve measurements. Synthetic rectangular boundaries and context removal can also affect predictions; this supports context sensitivity but does not prove that background is the only causal factor.',
    '## Dataset-domain comparison',
    table(['Dimension','RecyBat24','Legacy battery_review development'],[
       ['Images/annotations','1,200 images; 1,240 source boxes','440 nonbenchmark candidates; zero object boxes'],
       ['Background/lighting','Repeated conveyor and dark stripe; related acquisition setup','Mostly stock/plain backgrounds plus tabletop, floor and clutter; variable reflections/shadows'],
       ['Subtypes','Cylindrical, pouch, prismatic cells','Cylindrical/coin cells, phone/laptop packs, large battery products and enclosed power banks; source labels are broad'],
       ['Resolution',str(domain['recybat_source']['median_dimensions']),f"Median {domain['legacy_nonbenchmark']['median_dimensions']}; maximum dimensions {domain['legacy_nonbenchmark']['max_dimensions']}"],
       ['Mean near-white border',pct(domain['recybat_source']['mean_white_border_fraction']),pct(domain['legacy_nonbenchmark']['mean_white_border_fraction'])],
       ['Object size/position','Box-derived positions and sizes; selected test has no <32^2 small batteries at 640px','Object sizes/centers cannot be measured reliably without annotations; many reviewed products visually fill the frame'],
       ['Angle/occlusion','Varied rotation, touching cells and low-contrast wrappers in controlled source','Stock poses, piles/multiple cells and partial occlusion in reviewed examples; unverified metadata'],
       ['Mixed-material scenes','Not independent UMKM mixed waste','Some cluttered battery piles, but mixed-material scope requires review; not inferred from class name']]),
    'Border intensity is a measured context proxy, not a verified background mask. Agent visual inspection covers queue sheets 01, 02, 06, 10 and 15 (140 candidate thumbnails), with targeted tags explicitly labeled as agent observations. All 440 are available for human review; no specialist verification is fabricated. Existing 629-source labels split 440 train / 94 val / 95 test; all 189 nontraining images are excluded from development. Power banks/enclosed products need an explicit target decision rather than guessed internal battery boxes.',
    '## Benchmark protection and independence',
    f"The new protected manifest locks {len(guard['records'])} unique existing images: all prior protected records/failures, Phase 12 validation/test/regression references, all 262 Phase 13 test images, the 93 source regression images and both TACO batteries. All referenced paths/hashes and prior Phase 12/13 experiment files are frozen. Development candidates pass exact/raw hash, capture-group and rotation-aware near-duplicate guards. Known physical identities and photographer independence are incomplete for web images. The 93+2 and previous internal test results are regression measurements because their aggregate outcomes are already known; they are not a fresh independent test set. Fresh source-separated test count is zero.",
    '## Annotation availability and stopping rule',
    f"There are {availability['nonbenchmark_image_level_candidates']} development battery-product images, but zero reliable cross-domain battery detection annotations. The full cached TACO COCO metadata contains only two battery boxes (image IDs 82 and 456), both already locked; no unused battery boxes are hidden in that cache. RecyBat supplies same-domain source boxes, which cannot supply the missing diverse positives. Image-level labels, model boxes and blank labels are not converted into verified detection labels. With no adequate cross-domain boxes, zero recovery runs are authorized by readiness; automatic batch-size selection, early stopping and the 30-epoch recovery limit are therefore not invoked. Missing fresh test data is a separate evaluation limitation, not the sole training blocker.",
    '## Human annotation queue and exact next-data requirements',
    f"human_annotation_queue.csv has {len(queue)} pending rows: 440 battery-product candidates and {len(controls)} former training controls needing exhaustive battery-absence review. Priority P0 includes selected clutter/multiple-cell/nonwhite-background examples and unrelated-object controls; annotations and target-scope decisions remain empty. Fifteen positive contact sheets and four negative-candidate sheets reuse original paths. Source license/URL/hash, resolution, future split, capture group, subtype, occlusion, annotator and reviewer fields are retained. Future split stays unassigned. Machine predictions are not inserted into annotation_file or box_count.",
    'Planned pilot requirements (collection targets, not existing counts or accuracy guarantees): 200 diverse positive train + 50 positive validation images; 100 train + 50 validation verified battery-negative images; development captures spanning at least two independently documented non-conveyor families. Reserve a fresh third-source test of 100 positives + 50 negatives, with no photographed object/capture overlap. Target small-battery coverage 40/10/20 and mixed-material positives 40/10/20 across train/val/test; these subsets can overlap. Define small using annotated area after 640px letterboxing. Include all five materials, cans/containers/tools, multiple cells, occlusion and variable illumination. Exhaustively box every supported visible battery; record eligibility for enclosed products and unknown objects. All annotations need independent reviewer checks, and deployment-intended photos require cleared rights. annotation_requirements.json records the plan. These targets do not retroactively label the current queue or justify ignoring remaining field-validation uncertainty.',
    '## Compatible baseline comparison',
    table(['Frozen image set','n','Old classifier P(battery)>=0.5','Phase 13 detector','Scope'],historical),
    'The same regression image IDs are used in each row. The historical generic review rule P(material_candidate)<0.8 reviews 39/182 RecyBat battery images, 93/93 legacy battery-product images, and 1/2 TACO battery scenes; that broader rule is not battery-specific recognition. Development comparison on identical 25 selected images recognizes 19/19 legacy and 0/6 RecyBat with the classifier, versus 0/19 and 6/6 with the detector. Both models have seen their respective training-source examples; this diagnostic contrast is not an independent accuracy claim. There is no corrected-pipeline candidate and no newly trained recovery model to compare.',
    '## Preserved detector metrics, not new independent results',
    table(['Measurement','Frozen Phase 13 result'],[
       ['Internal mAP50',pct(previous['detection_map']['metrics/mAP50(B)'])],
       ['Internal mAP50-95',pct(previous['detection_map']['metrics/mAP50-95(B)'])],
       ['Image-level recall / FN rate',f"{pct(previous['primary']['recall'])} / {pct(previous['primary']['false_negative_rate'])}"],
       ['Object IoU50 precision / recall',f"{pct(previous['localization']['precision'])} / {pct(previous['localization']['recall'])}"],
       ['Nominal valid-material false-positive rate','0/60; 12 images per category; source labels do not establish safety'],
       ['All battery-negative controls false-positive rate','0/80; includes 20 unsupported controls'],
       ['Small batteries','0 small GT battery boxes; sensitivity not measured'],
       ['Mixed TACO scene','0/1 image detected; only one mixed regression example'],
       ['Cross-source product recall / TACO recall','0/93 / 0/2; now regression-only'],
       ['Checkpoint',f"{read(OLD/'training_summary.json')['best_bytes']:,} bytes; SHA {read(OLD/'training_summary.json')['best_sha256']}"],
       ['GPU inference median',f"{previous['latency']['median_reported_gpu_ms_per_image']:.3f} ms/image, warmed framework FP32 batch eight"],
       ['End-to-end inference',f"{previous['latency']['end_to_end_ms_per_image']:.3f} ms/image, Phase 13 decode/preprocess included"]]),
    'No new test-set mAP, small-object performance or recovery improvement is fabricated. Current development raw-forward timings are diagnostic and not substituted for the previous warmed latency benchmark. No browser/mobile latency or contamination labels are available.',
    '## Storage, preservation and verification',
    f"Phase 13.1 growth at report measurement: {storage['phase131_growth_bytes']:,} bytes. Conservative cumulative acquisition peak plus post-cleanup phase growth: {storage['cumulative_additional_charged_bytes']:,} / 5,000,000,000 bytes. No dataset/weight download, checkpoint overwrite, source-image duplicate tree, offline augmentation or protected-data deletion. All previous checkpoints/results and report digests remain unchanged. completion_verification.json records tests, queue separation, frozen hashes and no application changes.",
    '## Recommendation',
    'Retain the Phase 13 checkpoint as a failed research artifact; abandon its current weights as a deployment candidate. Keep hazard inference inactive. Continue declaration-based safety screening, server-side policies and admin review. Do not start another recovery iteration until suitable annotated development data exists and a separate next phase is requested. Battery recognition cannot certify B3, chemical or infectious safety and cannot automatically approve materials. No frontend, backend, Convex, SABER integration or production setting changed.'
    ]
    (AI/'docs/PHASE131_HAZARD_RECOVERY_REPORT.md').write_text('\n\n'.join(text)+'\n',encoding='utf-8')
    save('probe_completion_status.json',{'measurement_artifacts_complete':True,'training_runs':0,
          'initial_float_tolerance_assertion_corrected':True,'final_console_json_import_corrected':True,
          'original_diagnostic_logs_retained':True,'numeric_results_recomputed_or_tuned':False})
    print(json.dumps({'queue_rows':len(queue),'training_runs':0,'report':'ai/docs/PHASE131_HAZARD_RECOVERY_REPORT.md','storage':storage}))


if __name__=='__main__':report()
