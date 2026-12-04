# SisaJadi Phase 2.10 material dataset

This snapshot recognizes the dominant material. Finished textile garments and plastic containers can qualify. Organic images must still depict leftover or discarded material. Every retained image has an agent visual decision from this phase or inherits one from Phase 2.9. The review status makes that distinction explicit. There are **zero human-verified labels** and no model predictions were converted to labels.

## Source inventory and review funnel

Inventory covered the five local ZIPs, their existing extractions, and the four older material manifests. The archives contained 108,008 image entries (108,005 with a `.jpg` extension and three with `.jpeg`), one RealWaste README, and no nested archives. Extension counts describe filenames, not decoded formats. The previous review ledgers recorded 2,249 distinct source paths, of which 299 had been accepted by at least one older manifest and 1,950 had not. The separate inventory includes every original source label and its count.

| Archive and extracted directory | Image entries | Source and rights notes |
|---|---:|---|
| `archive.zip`, `extracted/archive` | 36,777 | [Garbage Classification V2](https://www.kaggle.com/datasets/sumn2u/garbage-classification-v2), MIT listing, image-level rights vary |
| `archive (1).zip`, `extracted/archive-1` | 15,515 | [Garbage Classification (12 classes)](https://www.kaggle.com/datasets/mostafaabla/garbage-classification), open database with original image copyrights |
| `archive (2).zip`, `extracted/archive-2` | 50,154 | [Waste Classification data](https://www.kaggle.com/datasets/techsash/waste-classification-data), CC BY-SA 4.0 listing, image-level rights unverified |
| `fwnet-wood.zip`, `extracted/fwnet-wood` | 810 | [FWNet](https://zenodo.org/records/20674124), CC BY 4.0 record, mixed workshop and web provenance |
| `realwaste.zip`, `extracted/realwaste` | 4,752 | [RealWaste](https://archive.ics.uci.edu/dataset/908/realwaste), use the bundled CC BY-NC-SA 4.0 restrictions pending clarification of the conflicting CC BY listing |

Archive-wide SHA-256 found 73,934 distinct hashes, 33,360 duplicate groups, and 34,074 redundant entries. Of these duplicate groups, 8,631 span multiple sources. Source filtering removed 49,595 entries in the known standardized or mirror trees and 17,584 entries in unrelated source categories. These are disjoint filters. The remaining 40,829 candidate entries reduced to 37,087 canonical input candidates after exact deduplication. This canonicalization removes 3,742 candidate copies and does not add them to the archive-wide duplicate count.

Decoded every canonical candidate and compared its extracted bytes with the archive hash. Of 37,087 candidates, 37,084 passed and three multi-frame MPO files with `.jpg` extensions were excluded. Decoding and hashing establish file integrity, not its material label. Archive entries excluded by source filter or known replica layout were inventoried and hashed, without a per-image material judgment.

Reviewed selected contact sheets across every source, applying the new criteria to garments, packaging, wood boards and chips, and visually identifiable residues. Source labels and fingerprint matches only guided selection and review priority. The full remaining queue includes every unapproved, valid canonical candidate that was not explicitly ruled out. Its priority combines review notes, proximity to an approved image, and the specificity of the source label. It is a triage heuristic, not a calibrated probability. Ambiguous images remain outside the dataset.

## Grouping and eligibility

The 128-bit directional hash uses 90-degree orientation comparisons at distance 8. Connected near-image groups stay in one split. The splitter also groups EXIF camera/day sessions within a source, all RealWaste files as one known collection site, and known alternate views from Phase 2.9. Where the capture group is unknown, the manifest leaves it null. The grouping cannot identify all alternate views or infer producer IDs. The resulting shares target 70/15/15 with seed 42, subject to whole-group assignment.

Each manifest record has a raw file path, source dataset, original label, target class, content hash, duplicate group, capture group, split group, domain, review status, and license status. This snapshot is for local research. All `commercial_eligible` values are false under the current review policy. Domain labels describe depicted material or scene, not an attested supplier or production lot. Furniture workshop offcuts and shavings can be recorded as production waste when supported by their collection context. Finished products and household recyclables do not count as production examples.

## Final snapshot

| Class | Train | Validation | Test | Total |
|---|---:|---:|---:|---:|
| Textile | 433 | 93 | 93 | 619 |
| Wood | 166 | 35 | 35 | 236 |
| Plastic | 273 | 59 | 58 | 390 |
| Organic | 222 | 48 | 47 | 317 |
| **Total** | **1,094** | **235** | **233** | **1,562** |

The 2,190 visual decisions contain 1,283 source-level approvals, 520 exclusions, 385 deferrals, and two explicit snapshot exclusions after quality review. Source-level totals include copies, so they are not final unique-image counts. The final 1,562 files comprise 1,270 newly accepted unique files and 292 inherited from Phase 2.9. A coated insulated vessel and a mixed pile with visible packaging were removed from this snapshot only. The mixed pile had been in Phase 2.9, which remains unchanged.

Of the 37,087 canonical candidates, 1,562 were accepted, 35,086 were placed in the queue, 436 were excluded from the queue after material review, and three failed image validation. The queue includes the two quality-review quarantines with reasons. The near-image scan formed 265 non-singleton groups via 487 union links. Known near-image, capture, and related-view groups formed 1,099 split groups and did not cross splits. The split is new; do not treat its test results as paired with Phase 4 scores on Phase 2.9.

| Source | Retained images |
|---|---:|
| Garbage Classification (12 classes) | 545 |
| Garbage Classification V2 | 420 |
| RealWaste | 300 |
| FWNet | 271 |
| Waste Classification data | 26 |

The domain mix is 875 finished products, 533 generic material images, and 154 production waste images. All 154 production-waste examples depict wood. Of the 619 textile examples, 607 depict finished textile items and twelve depict generic remnants. Wood is the smallest class at 236 images, about 2.6 times smaller than textile. No valid image was removed to equalize class counts, and no augmentation or synthetic images were added.

### Label quality and readiness

The agent sampled 32 examples per class for the [textile](materials-phase210/review_sheets/textile.jpg), [wood](materials-phase210/review_sheets/wood.jpg), [plastic](materials-phase210/review_sheets/plastic.jpg), and [organic](materials-phase210/review_sheets/organic.jpg) review sheets. A pre-publication pass surfaced the two ambiguous images excluded above. This is a limited visual check, not a human agreement study or a population-wide estimate. Garment shape, stock backgrounds, and recognizable packaging can still act as shortcuts. The RealWaste collection stayed in train as one site. Val and test still share other archive sources with train, and the wood holdout is dominated by FWNet. Firm producer identities were unavailable.

**Experimental readiness:** suitable for a separate local four-class benchmark with source and domain breakdowns. The evaluation set remains too source-concentrated to establish performance on new producers. For production-oriented training, resolve image-level rights, review a stratified portion of the queue with humans, and build an independent producer holdout. Prioritize wood from new capture contexts and textile, plastic, and organic residues from existing candidates. The queue should be reviewed before requesting new downloads.

## Reproduce

Run from the repository root with the existing venv. Use fresh output names. The full visual decisions are in `ai/datasets/raw/phase210-visual-review.json`.

```powershell
.\ai\.venv\Scripts\python.exe ai/scripts/audit_phase210.py --output ai/experiments/phase210-audit-repeat --workers 8
.\ai\.venv\Scripts\python.exe ai/scripts/build_phase210.py --audit ai/experiments/phase210-audit-repeat --review ai/datasets/raw/phase210-visual-review.json --output ai/datasets/materials-phase210-repeat --seed 42
```

The builder writes `manifest.json`, `class_distribution.json`, `duplicate_audit.json`, `source_inventory.json`, and `review_queue.jsonl` beside the split folders. The original archives, dataset snapshots and prior experiments stay in place.
