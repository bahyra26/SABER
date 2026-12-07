"""Protect benchmark membership and raw-output interpretation."""
import unittest
import torch
from phase131_hazard import validate_development
from probe_phase131_hazard import candidates_from_raw


class RecoveryProtocolTests(unittest.TestCase):
    def test_dense_scores_are_not_sigmoided_twice(self):
        raw=torch.tensor([[[10.],[20.],[4.],[8.],[0.0002]]])
        rows=candidates_from_raw((raw,{}),False,1)
        self.assertTrue(torch.allclose(rows[0,:4],torch.tensor([8.,16.,12.,24.])))
        self.assertAlmostEqual(float(rows[0,4]),0.0002,places=8)
        self.assertEqual(float(rows[0,5]),0)

    def test_end_to_end_format_and_shape_validation(self):
        raw=torch.tensor([[[1.,2.,3.,4.,0.7,0.]]])
        self.assertTrue(torch.equal(candidates_from_raw(raw,True,1),raw[0]))
        with self.assertRaises(ValueError):candidates_from_raw(raw,False,1)

    def test_never_promote_missing_boxes_to_negatives(self):
        row=dict(split='train',processed_sha256='new',capture_group='',object_boxes=None,human_verified=False)
        guard={'records':[{'sha256':'locked'}],'protected_capture_groups':['locked-unit']}
        validate_development([row],guard)
        for changed in [dict(row,processed_sha256='locked'),dict(row,split='val'),
                        dict(row,capture_group='locked-unit'),dict(row,object_boxes=[]),dict(row,human_verified=True)]:
            with self.assertRaises(ValueError):validate_development([changed],guard)


if __name__=='__main__':unittest.main()
