# Phase 7.1 visual-condition dataset expansion

The existing archives supported 384 new image reviews across three batches. Including Phase 7, 475 images were visually screened and 407 have agent records. The agent accepted 295 as condition candidates, rejected 95, and deferred 17 with no usable binary observation. Human reviewers have verified zero images. Four labels support a small local weak-supervision benchmark. Suitability and production readiness remain unassessed.

## Review coverage

The five local archive catalogs contain 108,008 image entries. The Phase 7 index contains 37,084 valid canonical candidates after source-label filtering, exact deduplication and file validation. Phase 7.1 drew from all five sources and revisited images excluded during material classification. Batches A and B screened 160 images each across the four material hints and mixed images. Batch C screened 64 additional organic and mixed candidates to look for rare condition cues. Source, prior decision and recorded domain form the sampling strata. Sampling places different capture groups first within each stratum and skips earlier image IDs and near-image groups.

| Prior material disposition | Screened |
|---|---:|
| Accepted | 175 |
| Queued | 216 |
| Excluded | 84 |

| Source | Indexed | Screened | Accepted condition candidates | Rejected | Rights limitation recorded upstream |
|---|---:|---:|---:|---:|---|
| Garbage Classification (12 classes) | 7,601 | 95 | 58 | 24 | Open Database terms with original author image rights |
| Garbage Classification V2 | 1,514 | 76 | 55 | 12 | MIT listing with varying image rights |
| Waste Classification Data | 24,733 | 79 | 36 | 35 | CC BY-SA 4.0 listing with image-level rights unverified |
| RealWaste | 2,581 | 103 | 63 | 17 | Bundled CC BY-NC-SA 4.0 differs from its public listing |
| FWNet | 655 | 122 | 83 | 7 | CC BY 4.0 listing with mixed workshop and web provenance |

All 37,084 candidates remain commercially uncleared. Preserve source attribution and resolve image-level rights before commercial use. The RealWaste archive remains under the more restrictive bundled terms pending clarification. The archived rights evidence is documented in the material audit. [Source inventory and rights](../datasets/PHASE210_REPORT.md)

The 295 candidates include 66 textile, 75 wood, 73 plastic, and 81 organic images. Of these, 38 were previously excluded from the material dataset. The inherited domain field identifies 17 as production waste. The rest are 54 finished products, 74 generic material images and 150 with unknown domain. The inherited domain describes the indexed source image. Producer origin still needs confirmation. Finished garments, bottles and intact produce provide visual comparisons. They can also give a model shortcuts unrelated to the target marketplace.

The screening leaves 36,609 indexed images visually unscreened and 36,677 without an annotation record, including 68 screened during the Phase 7 pilot without detailed records. Archive entries outside the canonical index received source-label and duplicate filtering in the earlier audit. Their pixels were outside this pass. The expansion prioritizes interpretable positives and negatives from currently accessible sources. It does not estimate prevalence across the archives.

## Agent-proposed condition labels

These counts cover the 295 accepted agent candidates. The expansion summary also reports every state across all 407 records, including exclusions and deferred examples.

| Condition | Present | Absent | Uncertain | Not observable | Not reviewed | Unknown |
|---|---:|---:|---:|---:|---:|---:|
| Visible stains | 6 | 157 | 41 | 39 | 52 | 0 |
| Visible dirt | 23 | 245 | 15 | 0 | 12 | 0 |
| Wet appearance | 0 | 11 | 58 | 214 | 12 | 0 |
| Suspected mold | 13 | 220 | 48 | 5 | 9 | 0 |
| Discoloration | 71 | 163 | 54 | 0 | 7 | 0 |
| Visible decay | 13 | 59 | 34 | 180 | 9 | 0 |
| Physical damage | 26 | 119 | 32 | 110 | 8 | 0 |

The uncertain eligibility group contains 183 images. It overlaps the accepted group when a photo supports a binary observation for one condition and leaves another unresolved. Uncertain, unknown, not-observable and not-reviewed states stay masked. Reviews distinguish expected materials and effects, such as native sawdust, garment patterns and transparent reflections, from visible residue or structural damage. Growth-like textures require visual context. Surface appearance cannot establish contamination or chemical or biological safety.

## Duplicate and split audit

The archive-wide audit found 34,074 redundant archive entries by SHA-256 and 8,631 exact hash groups shared across archive sources. The Phase 7 valid index contains 264 multi-image near-image groups linked by 485 perceptual matches. The 128-bit directional hash compares 90-degree orientations, with a Hamming distance threshold of 8. The new split also carries forward prior split groups, evidence from 70 capture groups, and four visually flagged sets across 12 images. The flagged sets include the FWNet catalog series and similar bottle, panel and disc views. They are conservative grouping cues. Capture groups are unrecorded for 34,167 candidates, so alternate views or shared lots can still be missed.

After combining these links, the index has 33,735 groups. The accepted photos span 209 groups. The split uses seed 42 and whole groups, yielding 206 train, 45 validation and 44 test candidates. All 295 have at least one known state for a supported benchmark label. RealWaste stays in one partition. No exact ID or known near, prior, capture or visually linked group crosses splits. Sources can still recur across splits because the archive name alone does not identify a physical sample.

| Benchmark label | Train positive / negative groups | Validation positive / negative groups | Test positive / negative groups |
|---|---:|---:|---:|
| Suspected mold | 7 / 94 | 2 / 36 | 3 / 34 |
| Discoloration | 27 / 82 | 9 / 27 | 7 / 26 |
| Visible decay | 7 / 29 | 3 / 3 | 3 / 10 |
| Physical damage | 14 / 58 | 5 / 16 | 4 / 23 |

## Benchmark and production gates

The local weak benchmark requires at least five train and two validation and test groups per state and at least two archive sources per state across the dataset. These are Phase 7.1 engineering cutoffs for a small pipeline experiment. The four supported labels clear them. The test would measure agreement with agent proposals. Suspected mold and visible decay have only two and three positive validation groups, respectively, and every positive for both labels depicts organic material. Damage positives depict plastic or wood. Those limits make material recognition a potential shortcut and rule out generalizing the benchmark across materials. The weak benchmark configuration uses MobileNetV3-Small, image size 224, masked loss, batch 16, 10 epochs, patience 3 and seed 42. Thresholds would be selected on validation only. The existing trainer serves the human-reviewed workflow and rejects the weak manifest. An actual weak experiment requires an isolated entry point. No training run or accuracy measurements exist for Phase 7.1.

Visible dirt has 23 positive images from six groups. Visible stains have six positives from one group and source. Wet appearance has zero clear positives. Keep all three excluded from the weak benchmark. Start by reviewing the uncertain wet photos in the existing queue. Focus on visible droplets, a distinct external film or pooling on a clearly scoped target. Include comparable dry materials and difficult negatives such as glare, natural juices and translucent packaging.

The human-gated manifest has zero records and zero supported labels. Resolve labels through two independent reviewers, adjudicate unresolved disagreements when warranted, and inspect the resulting group and source coverage. The human training gate requires confirmed material and both states in all three splits, with at least three groups and two archive sources per state. Production use also requires cleared image rights, variation across real producer lots and evaluation on an independent, human-labeled holdout drawn from relevant MSME waste. The cutoffs above establish split feasibility. Production sample sizes depend on required error bounds and the uses the system will support.

## Prioritized human review

1. Start with queue sheets 01 and 02, rows H001 through H032. They cover all five sources and include two images previously identified as production waste. The full working queue holds 312 photos, including all 183 uncertain images. Priority weights rare positive proposals, uncertainty, and recorded production waste, then interleaves source and material strata.
2. Give each reviewer a separate copy of the blank CSV and keep the agent decisions out of their first pass. Open the original under `ai/` using `image_path`. Confirm the dominant target category, label all observable conditions, and record the supporting cue in `review_notes`. Leave insufficient evidence masked. Record shared lots or repeat views using a source-qualified `related_group`. Repeated images count as one group.
3. Set distinct reviewer IDs, `annotator_type=human`, and a timezone-aware `reviewed_at`. Complete the same 32 images independently for 64 review rows. Give disputed labels to a different adjudicator where useful. After the first round, rerun preparation and work through remaining high-priority queue rows until each intended label meets coverage. Prioritize verified independent stain, dirt and wet positives, followed by clearly observed negatives for those signs. Review rights and producer diversity before considering downstream use.

[Blank review CSV](../annotations/phase71-v1/human-queue/review_template.csv) · [Queue sheet 01](../annotations/phase71-v1/human-queue/queue-01.jpg) · [Queue sheet 02](../annotations/phase71-v1/human-queue/queue-02.jpg) · [Phase 7 taxonomy and reviewer instructions](PHASE7_VISUAL_CONDITION_CLASSIFIER.md)

## Reproduce or resume

Run from the repository root in PowerShell. The three completed batch folders contain their contact sheets, blank templates and separate agent decisions. Use every earlier batch template when generating another batch. The script writes new directories and refuses to overwrite the existing artifacts.

```powershell
$python = '.\ai\.venv\Scripts\python.exe'
$root = 'ai/annotations/phase71-v1'
$batches = 'a','b','c' | ForEach-Object { "$root/batch-$_" }
$sheets = $batches | ForEach-Object { "$_/review_template.csv" }
$agents = $batches | ForEach-Object { "$_/agent_observations.csv" }
& $python ai/scripts/expand_condition_dataset.py batch --output "$root/batch-d" --previous $sheets --pages 2 --seed 45
& $python ai/scripts/expand_condition_dataset.py build --output ai/datasets/conditions-phase71-repeat --queue-output "$root/human-queue-repeat" --agent $agents --sheets $sheets
```

To prepare a human-reviewed version, add `--human <reviewer-a.csv> <reviewer-b.csv>` to the build command and choose fresh output paths. Add a later completed batch to both input lists before rebuilding. The next sampling command makes a blank batch without proposing any labels. Batch A used seed 42 and two pages per category, batch B used seed 43 and the same categories, and batch C used seed 44 and `--categories organic mixed`.

[Expansion counts](../datasets/conditions-phase71-v1/expansion_summary.json) · [Weak-supervision candidate records and split](../datasets/conditions-phase71-v1/experimental.json) · [Weak benchmark configuration](../datasets/conditions-phase71-v1/weak_benchmark_config.json) · [Human-reviewed manifest](../datasets/conditions-phase71-v1/manifest.json) · [Human readiness audit](../datasets/conditions-phase71-v1/readiness.json)
