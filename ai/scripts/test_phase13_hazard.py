"""Checks for annotation and benchmark boundaries."""
import unittest
from phase13_hazard import validate_box, validate_splits
from evaluate_phase13_hazard import select_threshold, localization, image_metrics, screening_outcome


class ProtocolTests(unittest.TestCase):
    def test_bbox_geometry(self):
        self.assertEqual(validate_box([10,20,20,40],100,100),[0.2,0.4,0.2,0.4])
        for b in [[-1,0,3,4],[99,0,5,4],[0,0,0,4],[float('nan'),0,4,5]]:
            with self.assertRaises(ValueError):
                validate_box(b,100,100)

    def test_capture_and_failure_protection(self):
        row=dict(split='train',processed_sha256='a',raw_sha256='raw-a',capture_group='unit-1')
        validate_splits([row],set())
        with self.assertRaises(ValueError):
            validate_splits([row],{'a'})
        with self.assertRaises(ValueError):
            validate_splits([row,dict(row,split='test',processed_sha256='b',raw_sha256='raw-b')],set())

    def test_threshold_uses_validation_constraint(self):
        rows=[{'objects':[1]},{'objects':[1]},{'objects':[]}]
        threshold,_=select_threshold(rows,[0.9,0.7,0.8])
        self.assertEqual(threshold,0.9)
        self.assertEqual(image_metrics(rows,[0.9,0.7,0.8],threshold)['fp'],0)
        with self.assertRaises(ValueError):
            select_threshold(rows,[float('nan'),0.7,0.8])

    def test_one_prediction_matches_only_one_object(self):
        obj={'normalized_label':'battery','bbox_xywh':[0,0,10,10]}
        rows=[{'objects':[obj,obj],'width':'640','height':'640'}]
        metrics=localization(rows,[[{'xyxy':[0,0,10,10],'confidence':0.9}]],0.5)
        self.assertEqual((metrics['tp'],metrics['fn'],metrics['small_matched']),(1,1,1))

    def test_review_states_never_certify_safety(self):
        self.assertEqual(screening_outcome(None,0.5),'unavailable')
        self.assertEqual(screening_outcome(0.1,0.5),'no_supported_indicator_detected')
        self.assertEqual(screening_outcome(0.3,0.5),'uncertain')
        self.assertEqual(screening_outcome(0.5,0.5),'visible_hazard_indicator_detected')


if __name__=='__main__':
    unittest.main()
