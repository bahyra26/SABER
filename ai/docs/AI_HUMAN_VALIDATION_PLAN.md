# SABER AI human validation plan — Phase 16

Five original queues plus protected OOD failure references have been consolidated without modifying any original file. Exact processed SHA deduplication indexed **5075 references across 3435 unique photos**, removing 1640 repeated index references only. Unresolved references: 0; zero human/expert labels were invented. Physical objects with different image hashes were not silently merged.

Use ../experiments/phase16-combined-evaluation-v1/review_gallery.md to open originals, consolidated_review_index.csv as a separate blank template for each reviewer, and consolidated_review_references.json to trace every original queue/image ID, task and source label. Original phase-specific galleries and annotation instructions remain authoritative. The consolidated CSV indexes images; its row count is not the number of completed annotations or independent physical lots.

Priority counts: {"P0": 1434, "P1": 2001}. Prioritize plastic false reviews and missed unsupported objects, battery cross-domain box annotation, disputed material/mixed scope, condition same-fruit/session links and genuine production lots. P0 assignment reflects the original priorities and hazard/failure tasks; it is not a learned risk score. Never train, calibrate or tune thresholds on locked historical cases. Previously evaluated Phase 15 new-source candidates are also locked as regression references.

| Review task | Record | Required distinction |
|---|---|---|
| Material/scope | Five categories, unknown or mixed; incorrect source-label flag and object scope | Production waste vs post-consumer vs finished product vs generic/unknown |
| OOD | Eligible object scope, primary subject, mixed/occluded state and rationale | Foreground listing eligibility vs merely an annotated object somewhere in scene |
| Hazard | Review target scope and box every supported visible battery; annotation file and reviewer | Missing boxes are not negatives; model boxes are not human truth; appearance cannot certify contamination |
| Condition | Visible-sign states plus ambiguity/not-observable and evidence | Source fresh/rotten vs agent proposal vs human vs expert; no forced severity/mold labels |
| Identity | Physical object/bunch, lot, capture session and source environment | Unknown identities stay unknown; same-session images remain grouped |

Two independent reviewers should inspect full-resolution originals before viewing model scores. Preserve disagreements, use a separate adjudicator, and keep role/ID/time/provenance. Hazard scope and difficult deterioration signs need appropriate specialist review; expert confirmation must be attributable to an actual expert. Reuse existing Phase 13.1 and Phase 14 annotation schemas rather than creating guessed boxes or replacing source labels. All consolidated confirmed-category, condition, box-file, reviewer and expert fields remain blank.

For future Phase 17, collect rights-cleared UMKM lots from independent producers across all five classes, supported difficult plastics and unsupported/mixed objects. Allocate entire physical/capture families before splitting. Reserve fresh calibration development labels and an untouched source-held-out test; keep present benchmarks as regression only. Determine sample size from required error tolerances and subgroup precision, not a promised target count. Confirm image attribution and pretrained/weight lineage separately. This document is a plan, not completed human verification, data collection, model training or Phase 17 execution.
