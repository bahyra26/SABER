# Phase 7 visual condition classifier

Category identifies the broad material. Condition describes what can be seen in one photo. Suitability depends on the intended use and additional evidence. Keep seller reports, human annotations, and model outputs separate.

## Taxonomy

Scope each observation to the visible target material. Inspect the original image when a contact sheet lacks detail. Record multiple conditions when supported.

| Label | Present | Absent | Ambiguity and applicability |
|---|---|---|---|
| `visible_stains` | Local smear, ring, or residual-looking mark against comparable material | No such marks on the adequately visible surface | All four materials. Patterns, grain, coatings, and shadows can mimic stains. |
| `visible_dirt` | Soil-like particles, debris, or dust visibly deposited on the subject | No visible foreign particles in the assessed area | All four materials. Native fibers, grounds, or sawdust within the material are part of its structure. |
| `wet_appearance` | Droplets, pooling or a film with clear supporting visual cues | No visible wet cues in a view adequate to observe them | All four materials. Glare, gloss, transparent packaging, and oil can resemble water. Moisture content requires measurement. |
| `suspected_mold` | A localized fuzzy, filament-like, or powdery growth pattern | No growth-like appearance in an adequately resolved view | All four materials. Lint, dust, fibers, and glare can look similar. This records an appearance requiring review. |
| `discoloration` | Local color shift relative to a comparable part of the same material | No local change in the assessed area | All four materials. Intentional printing, coatings, grain, natural pigment and white balance can mimic shifts. |
| `visible_decay` | Visible breakdown, such as collapsed tissue or rot-like crumbling | No visible breakdown where it can be assessed | Primarily organic and wood. Use `not_observable` on textile or plastic where decay cannot be distinguished from wear. Ripeness or a cut edge is insufficient. |
| `physical_damage` | Obvious tear, crack, break, crushed deformation, or displaced seam | Observable edges and structure are intact | All four materials. Deliberate cuts, folds, holes, and wood shavings can reflect production rather than damage. |

Dark coffee grounds, black plastic, dark fabric, and dark wood provide no condition label from color alone. Composting can intentionally use partially decomposed material. A negative requires a visible surface adequate to assess that attribute. Use `uncertain` for competing explanations, `not_observable` for insufficient visibility, `unknown` for insufficient evidence or context, and `not_reviewed` for work still pending. All four values are masked in training. Derived `visually_clean` is true only when all seven states are absent, false when an observed condition is present, and null otherwise. It concerns the visible view. Chemical, food, and microbiological safety require independent evidence.

## Inventory and audit

The five ZIP central directories contain 108,008 image entries. The Phase 2.10 audit indexed 37,087 canonical candidates after archive filtering and exact deduplication. Phase 7 reconciled 37,084 valid candidates with the prior audit, accepted records, and queue. Three previously invalid files remain excluded. The indexed hints are 15,528 organic, 12,656 mixed, 5,643 textile, 2,923 plastic, and 334 wood. The accepted snapshot still has 619 textile, 236 wood, 390 plastic, and 317 organic.

| Archive source | Images in ZIP | Indexed candidates | License concern |
|---|---:|---:|---|
| Garbage Classification V2 | 36,777 | 1,514 | MIT listing, image rights vary |
| Garbage Classification (12 classes) | 15,515 | 7,601 | Open database, original authors retain image rights |
| Waste Classification Data | 50,154 | 24,733 | CC BY-SA 4.0 listing, image rights unverified |
| FWNet wood | 810 | 655 | CC BY 4.0 listing, mixed image provenance |
| RealWaste | 4,752 | 2,581 | Bundled CC BY-NC-SA 4.0 differs from the public listing |

The index includes 1,562 accepted, 35,086 queued, and 436 previously excluded images. The pilot covers 91 photos across sources and categories, including 32 accepted, 32 queued, and 27 excluded. Only three excluded photos had a plastic hint. The agent viewed all four sheets and made 23 detailed triage records, including three exclusions for unclear material or mixed subjects. Prior source-filtered archive trees and the remaining queue have not been visually rescreened. The candidate index retains archive provenance, license, source aliases and grouping. It includes 70 recorded capture groups and 34,167 candidates without a capture group. Known near duplicates, prior split groups and capture metadata yield 33,742 combined groups. Producer and physical lot identities remain incomplete. Archive biases include garments in textile, consumer packaging in plastic, food in organic, and repeated stock or workshop views in wood. RealWaste's single acquisition site stays grouped. [Archive evidence](../datasets/PHASE210_REPORT.md) · [Local inventory](../annotations/phase7-v1/inventory.json)

| Condition | Agent present | Agent absent | Agent uncertain | Agent not observable | Agent not reviewed | Human-resolved present / absent |
|---|---:|---:|---:|---:|---:|---:|
| Visible stains | 0 | 0 | 5 | 0 | 18 | 0 / 0 |
| Visible dirt | 0 | 1 | 4 | 0 | 18 | 0 / 0 |
| Wet appearance | 0 | 0 | 3 | 0 | 20 | 0 / 0 |
| Suspected mold | 1 | 2 | 2 | 1 | 17 | 0 / 0 |
| Discoloration | 6 | 1 | 1 | 0 | 15 | 0 / 0 |
| Visible decay | 0 | 2 | 4 | 1 | 16 | 0 / 0 |
| Physical damage | 2 | 4 | 2 | 1 | 14 | 0 / 0 |

The Phase 2.8 and 2.9 sheets contain 293 pending rows with unknown conditions. No human labels were found. The agent's triage does not enter the training manifest. Zero images are currently eligible for any split. The pilot has illustrative discoloration, physical damage and growth-like appearances. It needs clear positive and visible-negative examples for every target, especially dirt, wet appearance, stains and decay. Prioritize paired near misses, such as glare versus droplets, print versus stain, native particles versus dirt, and intentional cuts versus tears. Collect or identify several independent lots and contexts per sign before assigning a training label. [Readiness audit](../datasets/conditions-phase7-v1/readiness.json) · [Agent triage](../annotations/phase7-v1/agent_observations.csv)

## Human review

1. Copy the [pilot template](../annotations/phase7-v1/review_template.csv) to one CSV per reviewer. Use the [textile](../annotations/phase7-v1/textile.jpg), [wood](../annotations/phase7-v1/wood.jpg), [plastic](../annotations/phase7-v1/plastic.jpg), and [organic](../annotations/phase7-v1/organic.jpg) sheets to find each original under `image_path`. Review independently before checking the agent notes. For mixed scenes, record a condition only when the target material is identifiable.
2. Confirm the category and any supportable subtype. Leave composition unknown without supplier or marking evidence. Preserve source, license, prior category, domain and recorded capture fields. Add a source- or producer-qualified `related_group` for repeated views of the same physical lot. Assign each condition a state. Document evidence, limitations, or reason to exclude in `review_notes`.
3. Real reviewers set `annotator_type=human`, a distinct ID, and an ISO timestamp with a time zone. Use `reviewed`, `needs_review`, or `excluded` as appropriate. After two independent reviews, a distinct adjudicator can resolve disputed values. Without adjudication, disagreements remain uncertain. Human exclusion keeps the image out.
4. Build a fresh dataset version. Preparation validates CSV fields and source identity, groups exact IDs and related candidates, and attempts a seeded 70/15/15 split. For each supported condition both states must occur in all splits, with at least three groups and two sources per state overall. This protects split feasibility and flags source concentration. Review actual support, lots, and variation before starting a benchmark.

Run from the repository root in PowerShell. Keep outputs local and use fresh paths.

```powershell
$python = '.\ai\.venv\Scripts\python.exe'
$pilot = 'ai/annotations/phase7-v1'
& $python ai/scripts/prepare_condition_dataset.py pilot --index "$pilot/candidates.jsonl" --previous "$pilot/review_template.csv" --include-mixed --output ai/annotations/phase7-next-batch
& $python ai/scripts/prepare_condition_dataset.py prepare --index "$pilot/candidates.jsonl" --reviews "$pilot/reviewer-a.csv" "$pilot/reviewer-b.csv" --output ai/datasets/conditions-phase7-reviewed-v1
```

The `inventory --output <new-path> --seed 42` command regenerates the index and first pilot from existing files. The `pilot` command skips exact IDs from every supplied prior template without rechecking archive inventory. [Phase 7 CSV vocabulary](condition_annotation_schema.json)

## Architecture and evaluation

Use ImageNet-initialized MobileNetV3-Small with one logit per supported label and independent sigmoid probabilities. A shared backbone reduces browser loading relative to multiple binary models. Separate binary heads or models could be useful for conditions needing very different framing. A mutually exclusive softmax classifier cannot express co-occurring observations. The current YOLO26n material classifier stays separate. [TorchVision MobileNetV3-Small](https://docs.pytorch.org/vision/stable/models/generated/torchvision.models.mobilenet_v3_small.html)

The prepared trainer masks unresolved targets, weights positives by train-set imbalance, and uses validation loss for early stopping. Defaults are 224 px RGB bilinear aspect-fit with padding, ImageNet normalization, AdamW at 0.0003, batch 16, 30 epochs, patience 5, and seed 42. Aspect-fit retains edges that a center crop could hide. Use CUDA where available or CPU fallback. Deterministic kernels are requested with warnings if unavailable. The RTX 4050 Laptop GPU was detected with 6,141 MiB VRAM. After actual human review has confirmed sufficient visual and source diversity, pass its evidence to the trainer:

```powershell
$manifest = 'ai/datasets/conditions-phase7-reviewed-v1/manifest.json'
$run = 'ai/experiments/condition-phase7-reviewed-v1'
# Set $diversityNote to the actual human findings for this manifest.
& $python ai/scripts/train_condition_classifier.py --manifest $manifest --output $run --device auto --diversity-note $diversityNote
& $python ai/scripts/evaluate_condition_classifier.py --manifest $manifest --run $run --output "$run/test_metrics.json"
& $python ai/scripts/test_condition_pipeline.py -v
```

The evaluator selects thresholds by per-label validation F1 and freezes them for test. It reports precision, recall, F1, macro and micro F1, precision-recall curves, false-positive and false-negative rates, and coverage for optional abstention. Material-specific results include support counts and report undefined rates as null. Do not tune settings from test scores.

Training and evaluation were gated off by the empty human-reviewed label set. No checkpoint, performance metrics, or condition ONNX exists. Six in-memory engineering tests passed, including grouping, disagreement handling, masked gradients, metrics, and forward shape on CPU and CUDA. TypeScript and ESLint passed. When a real checkpoint is ready, plan a separate FP32 ONNX export with recorded preprocessing, output order, checksum, and verified sigmoid behavior. Compare PyTorch, Python ONNX Runtime and WebGPU/WASM on identical inputs, including timings and a parity report. Keep the weights local pending rights clearance. [PyTorch ONNX export](https://docs.pytorch.org/docs/stable/onnx.html)

## Output contract and Phase 8

The [TypeScript contract](../../src/lib/ai/material-condition.ts) defines version, material context, per-condition scores and statuses, unassessed labels, manual review, provider, latency, and typed errors. `not_detected` is a model observation about this view. Unsupported conditions, unreliable visibility, and model failures may make an assessment unavailable. Phase 7 does not add a prediction to the seller form, dev test route, or Convex.

- **Photo** can support broad category and visual observations. Exact composition, moisture content, storage history, and contamination history require evidence outside the photo.
- **Seller** supplies a specific material name, buyer specification or intended use, measured or reported moisture with method, storage duration and conditions, contamination history, and quantity.
- **Independent review** confirms critical identity, scope of inspection, and any supplier or test evidence required by the intended use. Keep its status, reviewer, date, and supporting record.

Phase 8 should define use-specific outcomes `suitable_candidate`, `needs_review`, `not_recommended_for_intended_use`, and `insufficient_information`. Handle missing critical evidence explicitly. Validate use-specific acceptance gates and reviewer overrides on independent producer lots. Confidence is one source of uncertainty for a visual observation and is separate from suitability.
