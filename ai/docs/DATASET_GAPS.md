# Material dataset gaps

The Phase 2.7 snapshot contains 209 category-labeled images. The archive images favor household examples. They do not provide verified ground truth for visual condition or intended reuse.

| Area | Current gap | What to collect |
|---|---|---|
| Textile offcuts | 0 verified images | Ask sewing and upholstery shops for irregular offcuts, threads, and roll ends. Include thin, thick, woven, and knitted samples and keep fiber documentation when available. |
| Wood offcuts and sawdust | 0 verified images | Ask carpentry and sawmill operators for cutoffs, shavings, and sawdust. Keep solid, engineered, coated, and unidentified wood documented separately. |
| Plastic production scraps | 122 images, largely household packaging | Collect molding runners, trim, rejected clean parts, film edges, and sorted flakes from producers. Record polymer markings and supplier records when present. |
| Organic production leftovers | 87 images, limited producer coverage | Ask food processors for fruit peels, vegetable trimmings, husks, and spent grounds. Record process and batch metadata rather than inferring origin from the photo. |
| Visual condition | 0 human-reviewed Phase 2.8 condition rows at initialization | Collect clear examples of apparently intact material and observable wear, tears, moisture, residue, discoloration, and cracking where relevant. Include photos where an area is occluded and reviewers must mark it unobservable. |

Start with roughly 100 distinct, rights-cleared lots for each missing category across several producers. Shoot one overview against a neutral background and a close-up for visible texture and defects, with consistent lighting and a ruler or scale reference. Retain varied real shop backgrounds, lighting, and camera devices for field checks. Log producer, lot, recording date, capture conditions, and permission to use the photo. Keep all views of a lot together. Hold out entire producers or batches for evaluation so near-identical views cannot leak across splits.

Pilot a shared set with two reviewers before scaling annotation. Check disagreements on subjective condition labels and gather more examples for rare labels. Keep an independent field test set and define acceptance criteria before training a four-class model or a condition model.

## Phase 2.8 pipeline smoke test

The existing Phase 2.7 category splits were copied into a separate two-class experiment. YOLO26n-cls ran for 3 epochs at batch 8, image size 224 and seed 42 on the RTX 4050. The validation-selected checkpoint scored **29/31 top-1 (93.55%)** on the existing held-out test split. Organic was **13/13** and plastic **16/18**. Both errors were plastic predicted as organic.

This result verifies that training and evaluation run end to end. The test set is small and drawn from the same archive sources as the training data. It cannot establish performance on new producers, suitability for intended reuse, or evaluation of materials outside the two classes.

From `ai/`, reproduce into a fresh experiment:

```powershell
.\.venv\Scripts\python.exe .\scripts\smoke_train_materials.py --output .\experiments\phase28-repeat --device cuda
```

The original run has its settings, input hashes, and test confusion counts in `experiments/phase28-two-class/smoke_results.json`.
