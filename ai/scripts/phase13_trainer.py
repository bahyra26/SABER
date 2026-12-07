"""Ultralytics adapter reading immutable images and in-memory manifest boxes."""

import numpy as np
from copy import copy
from ultralytics.data.dataset import YOLODataset
from ultralytics.models.yolo.detect import DetectionTrainer, DetectionValidator
from phase13_hazard import OUT, AI, read


class ManifestDataset(YOLODataset):
    def __init__(self, rows, **kwargs):
        self.manifest_rows={str(AI/r['file_path']):r for r in rows}
        super().__init__(img_path='manifest',**kwargs)

    def get_img_files(self, img_path):
        return list(self.manifest_rows)

    def get_labels(self):
        labels=[]
        for path in self.im_files:
            r=self.manifest_rows[path]
            boxes=[b['bbox_xywhn'] for b in r['objects'] if b['normalized_label']=='battery']
            labels.append(dict(im_file=path,shape=(int(r['height']),int(r['width'])),
                          cls=np.zeros((len(boxes),1),dtype=np.float32),
                          bboxes=np.asarray(boxes,dtype=np.float32).reshape(-1,4),
                          segments=[],keypoints=None,normalized=True,bbox_format='xywh'))
        return labels


def dataset(args,data,split,batch,stride=32):
    rows=[r for r in read(OUT/'research_manifest.json') if r['split']==split]
    return ManifestDataset(rows,imgsz=args.imgsz,batch_size=batch,augment=split=='train',hyp=args,
                           rect=split!='train',cache=False,single_cls=False,stride=stride,
                           pad=0 if split=='train' else 0.5,prefix=split+': ',task='detect',
                           classes=None,data=data,fraction=1.0)


class ManifestValidator(DetectionValidator):
    def build_dataset(self,img_path,mode='val',batch=None):
        return dataset(self.args,self.data,self.args.split,batch or self.args.batch,self.stride)


class ManifestTrainer(DetectionTrainer):
    def build_dataset(self,img_path,mode='train',batch=None):
        return dataset(self.args,self.data,mode,batch or self.args.batch,int(self.model.stride.max()))

    def get_validator(self):
        return ManifestValidator(self.test_loader,save_dir=self.save_dir,args=copy(self.args), _callbacks=self.callbacks)
