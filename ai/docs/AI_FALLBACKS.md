# Material classification fallback

The five-class classifier remains a local development model. Its weights have not changed in this update. Category confidence does not assess B3, contamination, condition, or eligibility for sale.

## Decisions

| Situation | Handling |
| --- | --- |
| Highest probability below 0.70 | `needs_review`; no automatic category selection. |
| Difference between the two highest probabilities below 0.20 | `needs_review`; explain that scores are similar. This also catches nearly uniform scores. |
| Missing/invalid probability distribution, unknown model version, model failure, or an explicit `needs_review` status | Require manual review. The backend does not turn these into a confident category using seller hints or text matching. |
| Seller identifies an object outside the categories | Choose **Tidak sesuai kategori / belum diketahui**. This records the existing `unknown` category and requires category review. |
| Confirmed prohibited material or a blocking declared risk | Hold frontend submission; backend safety rules block approval for confirmed prohibited checklist entries. Drafts can be retained for review. |
| Suspected contamination, missing declarations, or unclear hazard checklist entries | Manual safety review. Category confidence cannot clear these issues. |
| Admin approves a priority review | A written reason is required and recorded in the audit log. Confirmed B3 remains blocked even when a reason is supplied. |

Thresholds are provisional safeguards, not calibrated estimates of real-world accuracy. With five classes, the 0.70 confidence requirement already implies a larger lead over the runner-up; the margin check mainly explains why close predictions are deferred. A high-confidence result can still be wrong or depict an unfamiliar object. The active application has no visual B3 or unknown-object detector. A separate [screening experiment](AI_AUDIT_2026-12-06.md) has been trained on narrow review examples but is not promoted. Independent out-of-scope and contaminated-material data are needed before claiming broader capabilities.

The shared policy is implemented in `src/lib/ai/classification-policy.ts`. The browser uses it before automatic filling. SABER uses it in its analysis fallback and safety checks for listing writes, AI result persistence, and admin review. The legacy materials API also normalizes analysis status with this policy. New `clientOnnxAnalysis` requests should include the full `scores` array. Older records without scores remain readable and are treated as requiring review.

The frontend keeps the original prediction separate from the seller's category correction. Review does not imply that the material is hazardous: it means the evidence is insufficient for an automatic decision. Existing physical safety and upcycling restrictions still apply separately.

## Validation

- Local checks passed: 80 application tests, TypeScript, lint, and production build. All eight browser state scenarios passed, including keyboard controls and missing-model retry. Real uploads passed for every class under both execution providers.
- Application tests cover distributions, unsupported versions, legacy four-class evidence, uncertain analysis fallback, hazard escalation, and admin approval/audit boundaries. Convex action and mutation tests use mocked storage/session boundaries, not a deployed backend.
- Browser scenarios cover automatic filling, manual edits during inference, low confidence, close scores, uniform scores, explicit unknown selection, declared chemical risk, and retry after a missing model. They use synthetic probabilities to exercise states, not to measure classifier accuracy.
- Real model uploads cover all five categories with automatic WebGPU and forced WASM. Reference images verify integration and do not constitute a new accuracy benchmark.
- The authenticated seller upload-to-SABER round trip remains dependent on the separate frontend session/listing adapter integration. No deployment was performed.

## UI delivery gate

The fallback panel follows the existing form: ENERGY 1 / RHYTHM 1 / MOTION 1. Plain text, grouped controls and the existing borders keep attention on the suggested category and the required action. No new visual assets, navigation, colors, animation, or layout system were introduced.

| Check | Status and evidence |
| --- | --- |
| Hard gate: factual copy and claims | PASS: the panel explicitly limits the model to five categories and says that B3/contamination have not been checked. Scores come from model outputs. No testimonials, marketing figures, or compliance claims were added. |
| Hard gate: layout and readability | PASS: all eight browser scenarios check document width at 390 px. Close-score and hazard panel screenshots were visually inspected; text and buttons wrap. Existing foreground and zinc text colors are retained. |
| Hard gate: states and controls | PASS: idle/loading/error states remain; uncertain results show manual action; declared blocking risk hides confirmation and disables submission. Retry and unknown selection have real handlers. Locked categories hide category-changing controls. |
| Purpose gate | PASS: the score details support inspection; the unknown control records a category decision; the risk message explains why submission is held. No decorative effects were added. |
| Liveliness and consistency | PASS: the panel retains the seller form's spacing, border treatment, typography, and category names; the predicted material and actionable risk message are the focal points. |
| Craftsmanship | PASS: browser checks cover keyboard activation of confirmation and score details, retry, manual correction, mobile overflow, and page errors. The hazard scenario uses the dark color scheme. TypeScript, lint, application tests and production build validate the implementation. |

Local browser evidence is stored under `node_modules/.cache/ai-fallback-*.png`; it is not committed or published.
