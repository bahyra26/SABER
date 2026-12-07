# Phase 16: Combined AI Evaluation, Confidence Calibration and Decision Policy

**Phase 16 complete: no model retraining, no calibration fitting, no model export or activation, and no active application behavior changed.** Keep material V2 in its existing local development scope. OOD/policy D remain experimental; hazard and condition models remain disabled. No independent UMKM production-waste performance or fresh joint calibration is established.

## 1. Verified component and evidence inventory

The audit covers 15 logical components and all 29 existing PT/ONNX assets, including meaningful historical/last/interrupted checkpoints. Full inputs, outputs, bytes, versions, activation, evidence, limits, license status and integration readiness are in component_inventory.json and AI_MODEL_SELECTION_MATRIX.md. Before/after SHA manifests protect models, reports, queues, source rules, benchmarks, licensing records and manifests. No original data or weights were deleted.

Repository evidence verifies: material341/353 (96.60%) internal correct; Phase12 OOD547/575 (95.13%), AUROC0.990075, FAR16/272 and FRR12/303; six rejected plastics all classified plastic by V2; Phase13 battery176/182 internal image recall but0/93 legacy+0/2 TACO external; Phase13.1 no recovery training; Phase14 no new condition model due to suspected object leakage; Phase15 no new training and405 pending review photos. The 95 external battery cases are two separate source cohorts, not 95 new expert-verified independent objects. Historical metrics are not reinterpreted as field results.

## 2. Comparable photographic configurations

All configurations use identical measured frozen scores and image IDs on the Phase12 historical primary575 cohort (303 supported /272 unsupported). The 61 hard regressions (59 nominal supported +2 known shoes) stay separate. Source labels, physical-object uncertainty and mixed/foreground ambiguity remain. The material classifier has no sixth unknown class, so raw top-1 forces every photo into a category; that is a diagnostic baseline, not permission to publish.

A: raw material. B: current confidence >=0.7 and margin >=0.2 review rules. B2: B plus the prior four-way screening model at its previously frozen validation threshold; it does not verify safety. C0: raw material plus Phase12 OOD. C: current confidence rules plus Phase12 OOD. D: proposed three-state policy using frozen development-derived confidence, margin and OOD thresholds. Missing seller declarations cannot be evaluated from these photographs; actual declaration/safety rules are tested separately in synthetic business scenarios.

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 303/303 (100.00%) | 296/303 (97.69%) | 272/272 (100.00%) | 0/303 (0.00%) | 0/575 (0.00%) |
| B2 prior safety-screen baseline | 302/303 (99.67%) | 295/303 (97.36%) | 123/272 (45.22%) | 1/303 (0.33%) | 150/575 (26.09%) |
| B existing confidence rules | 302/303 (99.67%) | 295/303 (97.36%) | 228/272 (83.82%) | 1/303 (0.33%) | 45/575 (7.83%) |
| C0 raw material + OOD | 291/303 (96.04%) | 284/303 (93.73%) | 16/272 (5.88%) | 12/303 (3.96%) | 268/575 (46.61%) |
| C existing rules + OOD | 290/303 (95.71%) | 283/303 (93.40%) | 15/272 (5.51%) | 13/303 (4.29%) | 270/575 (46.96%) |
| D proposed uncertainty policy | 286/303 (94.39%) | 280/303 (92.41%) | 12/272 (4.41%) | 17/303 (5.61%) | 277/575 (48.17%) |

Every numerator/denominator is reported explicitly. Supported false rejection here means review/deferral rather than a permanent listing rejection. Manual review is category-review only; the independent admin publication gate remains required for575/575 primary and61/61 regression examples in any proposed listing workflow, not completed human reviews. Mandatory safety/admin checks remain even when a category is supported. Automatic listing approvals are zero for all configurations. Selective category error counts incorrect accepted supported categories and accepted unsupported source objects, over all accepted categories; this is source-proxy decision error, not safety error.

## 3. Tradeoff and protected regressions

C accepts supported290/303 (95.71%) and unsupported15/272 (5.51%). D accepts286/303 (94.39%) and12/272 (4.41%); correct supported category throughput changes283/303 to280/303. Manual category review changes270/575 to277/575. The 3/272 fewer unsupported accepts cost four fewer supported acceptances and seven additional reviews. This does not justify automatic selection or promotion; D's joint thresholds lack fresh validation.

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 59/59 (100.00%) | 47/59 (79.66%) | 2/2 (100.00%) | 0/59 (0.00%) | 0/61 (0.00%) |
| B2 prior safety-screen baseline | 42/59 (71.19%) | 34/59 (57.63%) | 2/2 (100.00%) | 17/59 (28.81%) | 17/61 (27.87%) |
| B existing confidence rules | 56/59 (94.92%) | 47/59 (79.66%) | 2/2 (100.00%) | 3/59 (5.08%) | 3/61 (4.92%) |
| C0 raw material + OOD | 38/59 (64.41%) | 30/59 (50.85%) | 1/2 (50.00%) | 21/59 (35.59%) | 22/61 (36.07%) |
| C existing rules + OOD | 36/59 (61.02%) | 30/59 (50.85%) | 1/2 (50.00%) | 23/59 (38.98%) | 24/61 (39.34%) |
| D proposed uncertainty policy | 34/59 (57.63%) | 30/59 (50.85%) | 1/2 (50.00%) | 25/59 (42.37%) | 26/61 (42.62%) |

Hard regressions are already known outcomes and never tune parameters. The baby boot remains an explicit difficult unsupported case. Six plastic failures remain uncertain under both C and D, with correct raw plastic predictions. No automatic unsupported decision or listing rejection is introduced. Because C already means review, D does not claim to recover six auto-accepted plastics or fix an existing hard-rejection behavior.

## 4. Confidence calibration and diagnostic curves

No fresh eligible calibration development set exists (n0). Original validation sets are protected prior evaluations, training images cannot supply honest held-out calibration, and new-source labels/identity groups remain unverified. Temperature scaling, separate automatic-unsupported thresholds and a newly optimized interval were therefore **not fitted**. No temperature or before/after gain is fabricated. The current raw confidence remains uncalibrated for real-world correctness.

Material calibration uses only303 supported source-labeled photos: ECE10=0.021416, multiclass Brier sum=0.043977, NLL=0.124684. OOD calibration uses575 binary source-labeled photos: ECE10 at the original0.5 class-confidence definition=0.029377, binary Brier=0.042615. These targets and denominators differ and must not be pooled. Reliability diagrams show unmodified confidence, not independent field calibration. confidence_distributions.json retains per-cohort supported/unsupported counts, means and fixed quantiles of material top-1, margin and OOD probability; these descriptive distributions do not select parameters.

threshold_analysis.json and reliability_coverage_tradeoffs.png contain a predeclared0..1 grid in0.05 increments for FAR/FRR and material coverage/selective error. These are descriptive curves on historical outcomes, with **no optimal point selected** and no parameter update. Threshold provenance in decision_policy_configuration.json references original Phase12 validation-selected operating points. Raw softmax is not a verified probability of correctness, hazard absence or suitability.

## 5. Experimental three-state policy

SUPPORTED: suggest category for seller confirmation/correction, continue safety/admin checks. UNCERTAIN: preserve scores, request category information/review, do not automatically reject. UNSUPPORTED: documented outside-scope confirmation, no forced category, safety remains independent. All paths prohibit automatic publication or admin override. Missing/invalid scores, unavailable inference and unclear photos yield uncertain.

Frozen support tests: top-1 >=0.844404041767120, top-two margin >=0.717068448662758, OOD <0.498065501451492. They reuse previous development-selected thresholds without touching protected validation/test data for new fitting. Joint validity is unverified. No calibrated automatic unsupported cutoff exists; high OOD scores alone stay uncertain. No actual human confirmation was supplied from dataset labels, so all model-only photographic negative outcomes remain uncertain, not unsupported. Full contract: AI_DECISION_POLICY.md. It is isolated Python research code, not an application adapter.

## 6. Plastic failure analysis and development diagnostics

Phase15 reproduces the six OOD scores0.640–0.924 at frozen threshold0.4980655, while material plastic confidence is0.9675–0.999997 and PyTorch/ONNX top-1 agrees. All six are also reviewed at0.5. This localizes rejection to OOD rather than material class order, tiny cutoff error or a found preprocessing implementation mismatch. Ambiguous lids/disks, transparent containers, color/reflection, framing and source bias remain possible visual causes; no matched source/segmentation experiment proves a single cause.

Five nonprotected original training plastic examples were chosen from the frozen Phase15 development manifest, not the six failures. OOD reviews0/5 originals and0/5 after each brightness0.8/1.2,90-degree rotation, scale0.65 gray-canvas and border-ablation variant. Thus this tiny probe does not reproduce the six failures and cannot establish invariance or identify a remedy. Per-image score shifts are preserved. Some examples may have been seen by OOD training; all results are diagnostic rather than independent accuracy. Brightness changes color/reflections; scale alters framing/context; destructive border ablation can hide object evidence. No labels, thresholds or checkpoints changed.

## 7. Safety rules and publication boundaries

Read-only inspection and existing rule regressions verify seller risk declarations, missing/contradictory evidence, prohibited flags and moderation rejection. sisa-safety-v1 and SABER safety rules are distinct existing layers; their meanings are documented rather than merged. Unsupported category and supported category both continue safety assessment. Model failure contributes no safety evidence. Inactive model-origin condition observations are ignored by suitability. Confirmed prohibited material cannot be published even with a stale approved status; pending/rejected listings and seller corrections cannot satisfy mandatory publication approval.

Synthetic checks exercise pure functions and existing mocked backend handlers, not a live deployed user roundtrip. Safety no_known_policy_trigger means no known rule trigger from supplied evidence, never safe certification. The orchestration entrypoint treats classification as advisory alongside separately confirmed category/evidence; D is not wired into it. Routing an unconfirmed shoe/electronic/mixed/unclear example to unknown is an isolated proposed-policy fixture, not a claim that the active UI already runs OOD.

## 8. Suitability, upcycling and economic evaluation

Unknown critical fields and contradictory condition observations retain null scores/reasons/provenance and suppress actionable steps. Suitability is a provisional deterministic fit score, separate from classification confidence and safety certification. Blocked material yields no actionable recommendations. Current knowledge base has25 provisional recipes: textile8, wood7, plastic6, organic4, **paper0**. Paper also lacks a dedicated suitability profile. Its scenario correctly returns no actionable recipe/score; missing coverage was not fabricated or silently added.

For the four supported recipe groups, scenarios check category matching, required tools as defined by each recipe, processing constraints and source provenance. Plastic feedstock deliberately has no seller tool requirement because an external processor handles shredding. Missing economic inputs yield null costs/revenue/surplus. A separate explicitly synthetic arithmetic fixture uses costs200, revenue300–600 and gross surplus100–400 IDR; these are test assumptions, not market prices, forecasts or financial outcomes. No recommendation depends on inactive hazard/condition predictions.

## 9. Synthetic scenarios and regression tests

| Synthetic scenario | Status |
| --- | --- |
| textile_declared_production_leftovers | PASS |
| wood_declared_production_leftovers | PASS |
| paper_declared_production_leftovers | PASS |
| plastic_declared_production_leftovers | PASS |
| organic_declared_production_leftovers | PASS |
| shoe | PASS |
| electronic_device | PASS |
| mixed_material_object | PASS |
| unclear_photograph | PASS |
| declared_prohibited_material | PASS |
| missing_seller_declaration | PASS |
| contradictory_condition_evidence | PASS |
| model_unavailable_with_declared_evidence | PASS |
| low_confidence_prediction | PASS |
| admin_rejection | PASS |
| seller_correction_cannot_approve | PASS |
| inactive_condition_model_evidence_ignored | PASS |
| economic_estimates_are_explicit_synthetic_assumptions | PASS |

Final synthetic scenarios: 18 passed / 0 failed. Existing safety/suitability/upcycling/intelligence/backend rule regressions: 74 passed / 0 failed. Seven additional Python policy/protocol tests cover invalid evidence, all three states, exact denominators, frozen threshold provenance, review deduplication, plastic deferral and locking all210 previously scored new-source candidates. Final completion_verification.json records counts and asset checks.

One initial harness assertion failed because it required a nonempty tools list for external-processor plastic feedstock. The recipe explicitly specifies tools=[] and processing requirements. The harness now checks exact recipe tool representation plus processing constraints. Initial17-pass/1-failure results remain preserved in scenario_results_initial.json; final18-pass/0-failure results are separate. Application behavior was not changed to satisfy a test.

## 10. Local photo-to-decision latency

| Configuration | n | Median ms | p95 ms |
| --- | --- | --- | --- |
| A_raw_material_only | 40 | 23.871 | 45.580 |
| B_existing_confidence_rules | 40 | 21.599 | 29.590 |
| C_confidence_rules_plus_ood | 40 | 37.409 | 48.323 |
| D_uncertainty_aware | 40 | 35.547 | 45.699 |

Measured on RTX4050 FP32 batch1,40 deterministic historical images/configuration after five warmups. Includes JPEG decode, EXIF/RGB,224px preprocessing, transfer, GPU inference, CPU probability transfer and decision logic. Both-model load time (5169.0 ms) is separate. No network, browser, seller interaction or backend/admin workflow is included. Fixed measurement order/cache/thermal variation prevents claiming D is inherently faster than C. Actual deployed end-to-end integration latency remains unmeasured. B2 timing is not newly measured; previous model timing remains in frozen evidence.

## 11. Consolidated human validation

Five original CSV queues plus OOD failure references yield 5075 indexed references, 3435 unique SHA photos, 1640 repeated references, 0 unresolved paths. P0=1434, P1=2001. Original files/annotations/images remain untouched. No physical-object grouping was inferred from different hashes. The CSV template remains blank for actual category/scope, condition, boxes, reviewer/time/confidence and expert fields. Review tasks cover OOD ambiguity, cross-domain battery boxes, condition leakage, six plastic rejections, uncertain material labels and real production lots. AI_HUMAN_VALIDATION_PLAN.md describes independent review and adjudication, rights checks and fresh source/capture-separated calibration/test collection.

## 12. Selection and Phase17 recommendation

| Component | Version | Selection | Activation / integration limit |
| --- | --- | --- | --- |
| Material classifier | material-classifier-five-v2 | RETAIN_ACTIVE | Local development enabled; production disabled; Retain current local development only; existing ONNX/browser parity, no new production approval |
| Historical material models | v1/phase210/earlier and interrupted V2 | DISABLED_INSUFFICIENT_EVIDENCE | Inactive historical artifacts; Not integration candidates; preserve for reproducibility |
| OOD screening | phase12-ood-v1 | EXPERIMENTAL_CANDIDATE | Inactive; Private evaluation only; no OOD ONNX/browser parity or integration adapter |
| Previous safety screening | safety-screening-v1 | DISABLED_INSUFFICIENT_EVIDENCE | Inactive; ONNX exists but not activated or exposed as safety verification |
| Battery detector | phase13-hazard-v1 | DISABLED_FAILED_GENERALIZATION | Inactive; Do not integrate current weights |
| Condition multi-head | condition-classifier-phase72-weak-v1 | DISABLED_INSUFFICIENT_EVIDENCE | Inactive; No supported condition inference or ONNX integration |
| Condition damage recovery | condition-classifier-phase73-damage-v1 | DISABLED_INSUFFICIENT_EVIDENCE | Inactive; Do not expose as verified damage evidence |
| Organic deterioration research | phase14-organic-deterioration-v1 | HUMAN_VALIDATION_REQUIRED | Inactive; no candidate model; Resolve grouping and labels first |
| Safety policy engines | sisa-safety-v1 / saber-policy-v1 | RETAIN_ACTIVE | Existing application code retained; live deployment not checked; Keep existing rules; authenticated end-to-end deployment not verified |
| Suitability engine | sisa-suitability-v1 | RETAIN_ACTIVE | Existing deterministic code retained; Preserve existing supported profiles and null/unknown behavior |
| Upcycling engine | sisa-upcycling-v1 / sisa-upcycling-kb-v1 | RETAIN_ACTIVE | Existing deterministic code retained; Retain existing scope; human validation of recipes remains needed |
| Economic estimator | unversioned module within current upcycling code | RETAIN_ACTIVE | Existing deterministic code retained; Use only explicit assumptions; no fabricated financial coverage |
| Integration entrypoints/browser inference | Current src/lib/ai, Convex and V2 browser assets | HUMAN_VALIDATION_REQUIRED | Existing code retained; no new wiring; Separate reviewed integration work required; no behavior change here |
| Uncertainty-aware decision policy | phase16-policy-v1-experimental | EXPERIMENTAL_CANDIDATE | Research-only inactive; Candidate logic only; not deployment-ready |
| New confidence calibration | Phase16 readiness decision | DISABLED_INSUFFICIENT_EVIDENCE | Not fitted/inactive; Acquire separate development labels before fitting |

Retain the current material model and existing rules within their present scope. C and D are offline experimental comparisons, not ready for activation. D's lower unsupported acceptance costs valid-material coverage and review load; its unsupported confidence tier is intentionally absent. Battery weights remain disabled for failed generalization; condition models lack sufficient verified evidence. No high archive score overrides those limits. New calibration and production promotion remain blocked.

For Phase17, recommend fresh human-reviewed production-lot evaluation, independent category/scope/condition declarations, a separate calibration development set, untouched source-held-out testing, explicit paper coverage decisions and a separately reviewed integration/parity/latency proposal. Keep historical cases as regression and hazard/admin checks independent. No Phase17 execution, retraining or active integration began here.

## 13. Storage, preservation and artifacts

At report measurement additional Phase16 AI bytes are 9,111,418; cumulative charged storage 925,086,156/5,000,000,000. The charge preserves the777,612,124-byte acquisition peak plus growth from the16,880,761,638-byte post-cleanup baseline. No new dataset/model download, offline augmentation, image copy tree, checkpoint, production ONNX export or protected deletion occurred. Compiled scenario code and review indexes stay inside this isolated experiment. Existing app source hashes and git tracked diff are checked at completion.

Main artifacts: component_inventory.json, model_asset_inventory.json, freeze.json, combined_metrics.json, decision_predictions.json, calibration_readiness.json, calibration_metrics.json, threshold_analysis.json, reliability_coverage_tradeoffs.png, decision_policy_configuration.json, plastic_regression_analysis.json, plastic_development_diagnostics.json, scenario_results*.json, existing rule test logs, rule_test_summary.json, consolidated_review_index.csv, consolidated_review_references.json, review_gallery.md, end_to_end_latency.json and completion_verification.json. All four requested documents are under ai/docs. Scripts are under ai/scripts; no active application imports them.

## Per-group photographic results

### accessories

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 0/0 (unavailable) | 0/0 (unavailable) | 30/30 (100.00%) | 0/0 (unavailable) | 0/30 (0.00%) |
| B2 prior safety-screen baseline | 0/0 (unavailable) | 0/0 (unavailable) | 20/30 (66.67%) | 0/0 (unavailable) | 10/30 (33.33%) |
| B existing confidence rules | 0/0 (unavailable) | 0/0 (unavailable) | 23/30 (76.67%) | 0/0 (unavailable) | 7/30 (23.33%) |
| C0 raw material + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 2/30 (6.67%) | 0/0 (unavailable) | 28/30 (93.33%) |
| C existing rules + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 2/30 (6.67%) | 0/0 (unavailable) | 28/30 (93.33%) |
| D proposed uncertainty policy | 0/0 (unavailable) | 0/0 (unavailable) | 0/30 (0.00%) | 0/0 (unavailable) | 30/30 (100.00%) |

### ceramics

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 0/0 (unavailable) | 0/0 (unavailable) | 26/26 (100.00%) | 0/0 (unavailable) | 0/26 (0.00%) |
| B2 prior safety-screen baseline | 0/0 (unavailable) | 0/0 (unavailable) | 15/26 (57.69%) | 0/0 (unavailable) | 11/26 (42.31%) |
| B existing confidence rules | 0/0 (unavailable) | 0/0 (unavailable) | 22/26 (84.62%) | 0/0 (unavailable) | 4/26 (15.38%) |
| C0 raw material + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 1/26 (3.85%) | 0/0 (unavailable) | 25/26 (96.15%) |
| C existing rules + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 1/26 (3.85%) | 0/0 (unavailable) | 25/26 (96.15%) |
| D proposed uncertainty policy | 0/0 (unavailable) | 0/0 (unavailable) | 1/26 (3.85%) | 0/0 (unavailable) | 25/26 (96.15%) |

### electronics

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 0/0 (unavailable) | 0/0 (unavailable) | 31/31 (100.00%) | 0/0 (unavailable) | 0/31 (0.00%) |
| B2 prior safety-screen baseline | 0/0 (unavailable) | 0/0 (unavailable) | 20/31 (64.52%) | 0/0 (unavailable) | 11/31 (35.48%) |
| B existing confidence rules | 0/0 (unavailable) | 0/0 (unavailable) | 27/31 (87.10%) | 0/0 (unavailable) | 4/31 (12.90%) |
| C0 raw material + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 0/31 (0.00%) | 0/0 (unavailable) | 31/31 (100.00%) |
| C existing rules + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 0/31 (0.00%) | 0/0 (unavailable) | 31/31 (100.00%) |
| D proposed uncertainty policy | 0/0 (unavailable) | 0/0 (unavailable) | 0/31 (0.00%) | 0/0 (unavailable) | 31/31 (100.00%) |

### mixed_materials

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 0/0 (unavailable) | 0/0 (unavailable) | 26/26 (100.00%) | 0/0 (unavailable) | 0/26 (0.00%) |
| B2 prior safety-screen baseline | 0/0 (unavailable) | 0/0 (unavailable) | 15/26 (57.69%) | 0/0 (unavailable) | 11/26 (42.31%) |
| B existing confidence rules | 0/0 (unavailable) | 0/0 (unavailable) | 19/26 (73.08%) | 0/0 (unavailable) | 7/26 (26.92%) |
| C0 raw material + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 1/26 (3.85%) | 0/0 (unavailable) | 25/26 (96.15%) |
| C existing rules + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 1/26 (3.85%) | 0/0 (unavailable) | 25/26 (96.15%) |
| D proposed uncertainty policy | 0/0 (unavailable) | 0/0 (unavailable) | 1/26 (3.85%) | 0/0 (unavailable) | 25/26 (96.15%) |

### organic

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 35/35 (100.00%) | 35/35 (100.00%) | 0/0 (unavailable) | 0/35 (0.00%) | 0/35 (0.00%) |
| B2 prior safety-screen baseline | 35/35 (100.00%) | 35/35 (100.00%) | 0/0 (unavailable) | 0/35 (0.00%) | 0/35 (0.00%) |
| B existing confidence rules | 35/35 (100.00%) | 35/35 (100.00%) | 0/0 (unavailable) | 0/35 (0.00%) | 0/35 (0.00%) |
| C0 raw material + OOD | 35/35 (100.00%) | 35/35 (100.00%) | 0/0 (unavailable) | 0/35 (0.00%) | 0/35 (0.00%) |
| C existing rules + OOD | 35/35 (100.00%) | 35/35 (100.00%) | 0/0 (unavailable) | 0/35 (0.00%) | 0/35 (0.00%) |
| D proposed uncertainty policy | 35/35 (100.00%) | 35/35 (100.00%) | 0/0 (unavailable) | 0/35 (0.00%) | 0/35 (0.00%) |

### other_unsupported

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 0/0 (unavailable) | 0/0 (unavailable) | 72/72 (100.00%) | 0/0 (unavailable) | 0/72 (0.00%) |
| B2 prior safety-screen baseline | 0/0 (unavailable) | 0/0 (unavailable) | 2/72 (2.78%) | 0/0 (unavailable) | 70/72 (97.22%) |
| B existing confidence rules | 0/0 (unavailable) | 0/0 (unavailable) | 66/72 (91.67%) | 0/0 (unavailable) | 6/72 (8.33%) |
| C0 raw material + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 8/72 (11.11%) | 0/0 (unavailable) | 64/72 (88.89%) |
| C existing rules + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 8/72 (11.11%) | 0/0 (unavailable) | 64/72 (88.89%) |
| D proposed uncertainty policy | 0/0 (unavailable) | 0/0 (unavailable) | 7/72 (9.72%) | 0/0 (unavailable) | 65/72 (90.28%) |

### paper

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 100/100 (100.00%) | 100/100 (100.00%) | 0/0 (unavailable) | 0/100 (0.00%) | 0/100 (0.00%) |
| B2 prior safety-screen baseline | 100/100 (100.00%) | 100/100 (100.00%) | 0/0 (unavailable) | 0/100 (0.00%) | 0/100 (0.00%) |
| B existing confidence rules | 100/100 (100.00%) | 100/100 (100.00%) | 0/0 (unavailable) | 0/100 (0.00%) | 0/100 (0.00%) |
| C0 raw material + OOD | 94/100 (94.00%) | 94/100 (94.00%) | 0/0 (unavailable) | 6/100 (6.00%) | 6/100 (6.00%) |
| C existing rules + OOD | 94/100 (94.00%) | 94/100 (94.00%) | 0/0 (unavailable) | 6/100 (6.00%) | 6/100 (6.00%) |
| D proposed uncertainty policy | 93/100 (93.00%) | 93/100 (93.00%) | 0/0 (unavailable) | 7/100 (7.00%) | 7/100 (7.00%) |

### plastic

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 35/35 (100.00%) | 35/35 (100.00%) | 0/0 (unavailable) | 0/35 (0.00%) | 0/35 (0.00%) |
| B2 prior safety-screen baseline | 35/35 (100.00%) | 35/35 (100.00%) | 0/0 (unavailable) | 0/35 (0.00%) | 0/35 (0.00%) |
| B existing confidence rules | 35/35 (100.00%) | 35/35 (100.00%) | 0/0 (unavailable) | 0/35 (0.00%) | 0/35 (0.00%) |
| C0 raw material + OOD | 29/35 (82.86%) | 29/35 (82.86%) | 0/0 (unavailable) | 6/35 (17.14%) | 6/35 (17.14%) |
| C existing rules + OOD | 29/35 (82.86%) | 29/35 (82.86%) | 0/0 (unavailable) | 6/35 (17.14%) | 6/35 (17.14%) |
| D proposed uncertainty policy | 27/35 (77.14%) | 27/35 (77.14%) | 0/0 (unavailable) | 8/35 (22.86%) | 8/35 (22.86%) |

### shoes

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 0/0 (unavailable) | 0/0 (unavailable) | 68/68 (100.00%) | 0/0 (unavailable) | 0/68 (0.00%) |
| B2 prior safety-screen baseline | 0/0 (unavailable) | 0/0 (unavailable) | 38/68 (55.88%) | 0/0 (unavailable) | 30/68 (44.12%) |
| B existing confidence rules | 0/0 (unavailable) | 0/0 (unavailable) | 57/68 (83.82%) | 0/0 (unavailable) | 11/68 (16.18%) |
| C0 raw material + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 1/68 (1.47%) | 0/0 (unavailable) | 67/68 (98.53%) |
| C existing rules + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 1/68 (1.47%) | 0/0 (unavailable) | 67/68 (98.53%) |
| D proposed uncertainty policy | 0/0 (unavailable) | 0/0 (unavailable) | 1/68 (1.47%) | 0/0 (unavailable) | 67/68 (98.53%) |

### textile

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 102/102 (100.00%) | 95/102 (93.14%) | 0/0 (unavailable) | 0/102 (0.00%) | 0/102 (0.00%) |
| B2 prior safety-screen baseline | 101/102 (99.02%) | 94/102 (92.16%) | 0/0 (unavailable) | 1/102 (0.98%) | 1/102 (0.98%) |
| B existing confidence rules | 101/102 (99.02%) | 94/102 (92.16%) | 0/0 (unavailable) | 1/102 (0.98%) | 1/102 (0.98%) |
| C0 raw material + OOD | 102/102 (100.00%) | 95/102 (93.14%) | 0/0 (unavailable) | 0/102 (0.00%) | 0/102 (0.00%) |
| C existing rules + OOD | 101/102 (99.02%) | 94/102 (92.16%) | 0/0 (unavailable) | 1/102 (0.98%) | 1/102 (0.98%) |
| D proposed uncertainty policy | 100/102 (98.04%) | 94/102 (92.16%) | 0/0 (unavailable) | 2/102 (1.96%) | 2/102 (1.96%) |

### toys

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 0/0 (unavailable) | 0/0 (unavailable) | 19/19 (100.00%) | 0/0 (unavailable) | 0/19 (0.00%) |
| B2 prior safety-screen baseline | 0/0 (unavailable) | 0/0 (unavailable) | 13/19 (68.42%) | 0/0 (unavailable) | 6/19 (31.58%) |
| B existing confidence rules | 0/0 (unavailable) | 0/0 (unavailable) | 14/19 (73.68%) | 0/0 (unavailable) | 5/19 (26.32%) |
| C0 raw material + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 3/19 (15.79%) | 0/0 (unavailable) | 16/19 (84.21%) |
| C existing rules + OOD | 0/0 (unavailable) | 0/0 (unavailable) | 2/19 (10.53%) | 0/0 (unavailable) | 17/19 (89.47%) |
| D proposed uncertainty policy | 0/0 (unavailable) | 0/0 (unavailable) | 2/19 (10.53%) | 0/0 (unavailable) | 17/19 (89.47%) |

### wood

| Configuration | Supported accepted | Correct category / all supported | Unsupported accepted | Supported review/deferral | Manual category review |
| --- | --- | --- | --- | --- | --- |
| A raw material | 31/31 (100.00%) | 31/31 (100.00%) | 0/0 (unavailable) | 0/31 (0.00%) | 0/31 (0.00%) |
| B2 prior safety-screen baseline | 31/31 (100.00%) | 31/31 (100.00%) | 0/0 (unavailable) | 0/31 (0.00%) | 0/31 (0.00%) |
| B existing confidence rules | 31/31 (100.00%) | 31/31 (100.00%) | 0/0 (unavailable) | 0/31 (0.00%) | 0/31 (0.00%) |
| C0 raw material + OOD | 31/31 (100.00%) | 31/31 (100.00%) | 0/0 (unavailable) | 0/31 (0.00%) | 0/31 (0.00%) |
| C existing rules + OOD | 31/31 (100.00%) | 31/31 (100.00%) | 0/0 (unavailable) | 0/31 (0.00%) | 0/31 (0.00%) |
| D proposed uncertainty policy | 31/31 (100.00%) | 31/31 (100.00%) | 0/0 (unavailable) | 0/31 (0.00%) | 0/31 (0.00%) |
