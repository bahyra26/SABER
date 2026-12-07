# Phase 12 dataset training readiness

Local research training gate: **PASS**. Deployment training gate: **BLOCKED**.
Human verification is incomplete; 0 selected records are human verified. Source labels and earlier agent review are not specialist ground truth.

## Post-cleanup verification

All 9,936 inventory image paths were checked, SHA-256 compared, and pixels decoded. All 1,471 protected benchmark paths and hashes were checked. 139 pre-cleanup model/checkpoint/annotation assets retain their original hashes. Existing ONNX assets, active material V2, experimental safety V1, pretrained weights, manifests, and evaluation references remain available. No deleted redundant dataset was recreated. CUDA and NVIDIA GeForce RTX 4050 Laptop GPU are available.

The five historical raw archives listed as missing in AI_WORKSPACE_CLEANUP_REPORT.md remain absent. They are not required by this manifest-backed experiment; no archive was reacquired. Historical experiment working-copy image paths removed by cleanup remain absent, with canonical dataset paths used instead.

## Actual inventory

| Objective | Images |
| --- | --- |
| material_classification | 3343 |
| material_condition_assessment | 1038 |
| unknown_object_screening | 2800 |
| visible_hazard_screening | 2755 |

Total 9,936; new/processed 4,654; reused 5,282. The acquisition inventory flags 4,233 images as image-rights compatible, not human approved or legally guaranteed. Existing review queue: 1,886. Protected unique images: 1,471; historical failure records: 67.

## Local research selection

| Split | Supported | Unsupported | Total |
| --- | --- | --- | --- |
| regression | 59 | 2 | 61 |
| test | 303 | 272 | 575 |
| train | 2462 | 1280 | 3742 |
| val | 367 | 281 | 648 |

Selected 5,026 images. Withheld 1,117:

| Reason | Images |
| --- | --- |
| ambiguous_source_annotation | 991 |
| training_overlaps_protected:exact_protected_benchmark_hash | 16 |
| whole_scene_litter_label_may_include_supported_materials_and_unresolved_rights | 110 |

The five-category material snapshot supplies in-distribution controls. Unambiguous SorTex textile remnants add difficult accepted textile controls. Wood and fabric examples retained from the original snapshot can resemble consumer goods; their existing category label is a research proxy, not a new listing-eligibility judgment. Existing unsupported glass/metal/footwear, source-labeled Open Images objects, and unambiguous SorTex OOD examples supply negatives. Toys and mixed consumer products are explicitly unsupported in this experiment.

All TACO scenes are withheld: image-level litter mappings can label supported plastic/paper scenes as unsupported, even when ambiguous_flag is false. Source bounding boxes do not automatically justify a whole-scene binary label. Unresolved Flickr image rights are an additional limitation. FWNet and other flagged ambiguous material candidates are withheld. No hazard/condition examples are relabeled or retrained.

Original train/validation/test memberships remain unchanged. Known historical failures are evaluated separately as regression; they do not enter training, checkpoint selection, or threshold tuning. The registry has 67 failure records but only 63 distinct image hashes: four images have multiple failure records. The 61 selected regression images include both missed shoes and 59 nominal supported material cases. Two battery images remain protected but are outside this OOD objective. No failure record is discarded.

All selected train candidates were screened against protected hashes, orientation dHash distance <=8, and known capture groups. Sixteen training candidates matching protected images were withheld. Recomputed selected cross-split near pairs: 0. Exact raw/processed hashes, capture groups, original split groups and near groups do not cross selected splits. These checks do not establish unknown physical object identities, especially for web-collected images.

## Rights separation and pretrained weights

research_manifest.json contains local research records, including noncommercial/unresolved source archives. It is explicitly excluded from deployment-intended training. rights_candidates_manifest.json contains 1,319 selected records carrying the prior acquisition audit's permissive image-rights flag:

| Split | Rights candidates |
| --- | --- |
| test | 193 |
| train | 923 |
| val | 203 |

Supported categories in that rights subset: textile. Missing paper, wood, organic and plastic positives blocks a rights-compatible five-category OOD training run. Image licensing does not establish label quality, all depicted third-party rights, or material safety. Commercial clearance is not claimed.

Open Images/SorTex metadata and original source records remain in place. Each experiment row retains image ID, original/provisional labels, source URL, raw/processed SHA-256, source dataset, original split, image-rights flag and review status. Inventory and source records provide attribution/provenance; no original annotations are overwritten.

Pretrained weight licensing is separate: local yolo26n-cls.pt and Ultralytics code/models carry AGPL-3.0 obligations unless covered by a suitable alternative license. This phase does not establish a proprietary deployment license. See [Ultralytics licensing](https://www.ultralytics.com/license) and [terms](https://www.ultralytics.com/legal/terms-of-service). [Open Images documentation](https://github.com/openimages/dataset/blob/main/READMEV2.md) distinguishes image CC-BY licensing from code/annotation terms. Existing image-specific metadata must remain attached; repository code licenses do not clear photos.

## Human review gallery

Experiment human_review_queue.csv prioritizes footwear among withheld cases and preserves reasons and image paths. review-01.jpg onward contains all withheld images in indexed contact sheets. These are review aids, not completed human decisions. Prioritize mixed footwear/textile, material-looking consumer goods, supported-only TACO scenes, workshop production lots, and source-specific label consistency. Human decisions must be recorded before any later deployment gate.

## Storage and freeze policy

No downloads, offline augmentation, duplicate image trees or source deletions. Training reads original images through manifests. The old acquisition baseline is preserved and not used to authorize new writes. Phase 12 measures growth from 16,880,761,638 post-cleanup bytes and conservatively charges the full prior acquisition peak (777,612,124 bytes) against the same 5,000,000,000-byte cap. Each epoch checks usage with a pre-training 300 MB reserve. This does not repair the legacy acquisition guard for future downloads.

Machine-readable evidence: ../experiments/phase12-ood-v1/readiness.json, post_cleanup_verification.json, research_manifest.json, rights_candidates_manifest.json, excluded_review_manifest.json. Frozen references are SHA-256 recorded. Research readiness permits exploratory training only.
