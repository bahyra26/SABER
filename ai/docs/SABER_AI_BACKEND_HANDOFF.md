# SABER AI backend handoff

**Release blocked by two existing handler gaps.** No Convex schema, business logic, environment activation or another team's application module was changed in Phase17. Evidence: [mock boundary probes](../experiments/phase17-integration-v1/backend_boundary_probes.json). Probes call registered handlers with in-memory fixtures and AI_MODE=off only in the isolated Node process; no deployment/environment/database writes occur.

## Required fixes owned by backend team

1. `AI17-B1`, high: `ai.analyzeMaterial` authenticates and checks quota but does not verify target listing ownership. Returned userId is not bound to args.listingId; `aiInternal.saveAiResultOnListing` accepts that ID without an owner check. Authorize listing/photo ownership and allowed role before processing or writing; prevent cross-owner AI result/flag mutation. Quota15/hour is not authorization.
2. `AI17-B2`, high: `ai.generateUpcycling` has no session/visibility/safety gate before returning cache or generating/writing recommendations. A blocked/rejected synthetic listing yields three rule ideas. Enforce server current listing/declaration/condition/admin safety before cached, rule or live output, and before cache writes. Blocked results must suppress actionable guidance. Apply equivalent gates to consultation branches, including special kardus handling, before assuming five-category business safety.

The older `materials` review contract has independent `listingGuard`, `policyActive` and `canPublish` predicates with attributable reports. It does not automatically protect the newer `listings`/`ai` contract. Keep both contract families explicit until backend chooses a migration path. `convex/ai.ts` defaults missing AI_MODE to live and invokes Gemini when a key exists; this is existing behavior, not a Phase17 addition. No paid/API path was called. Team must choose an approved disabled/no-paid path during integration and separately test configuration; Phase17 did not change production settings.

## Input and persistence requirements

Client predictions, confidence, schemaVersion, activation, reviewActions, rule outputs and reviewer IDs are untrusted. Revalidate supported model version, exact score set/class mapping, distribution, finite values, top-score consistency, timestamps, allowed fields and typed error states. Recompute server classification/safety policy from authoritative stored declarations. Never accept a client field that sets approval, moderation actor, approved policy version, safety exemption or ownership.

`toClientOnnxAnalysis` projects the fields accepted by newer SABER validator. Success includes modelVersion,status,analyzedAt,predictedCategory,confidence,scores,provider,inferenceMs. Error projection omits code, as required by that validator. Older `materials.analysis` expects original MaterialAnalysis and error code; do not interchange them. New AiAnalysis is an opt-in advisory wrapper, not a schema migration. Do not pass it wholesale into Convex validators.

Required future persistence: server-generated/bound analysis ID, schema/model/policy versions, image identity/hash where appropriate, immutable original suggestion, seller-confirmed category/correction, attributed declarations/condition reports, trusted admin review actor/time/reason, missing/conflicting evidence and null/unavailable assessments. Existing schemas do not persist every new envelope field. Plan migration with backend owner; Phase17 adds none.

Require authenticated session and ownership for seller changes, authorized admin identity for review, valid transitions and fresh server policy evaluation for publication. Seller category correction cannot approve. Missing relevant declaration/history, unknown category, conflicts, expired organic freshness evidence and admin rejection must retain their independent gates. A visual classifier cannot verify absence of B3, chemical/infectious contamination or suitability for consumption/structure.

Use shared `assessMaterialSafety`, `assessMaterialSuitability`, `assessMaterialIntelligence` and `recommendUpcycling` only with attributable validated inputs. Existing shared engine blocks actionable recipes for prohibited/rejected materials; the newer action bypasses that protection and must be fixed. It must not synthesize negative chemical-treatment/history declarations from category defaults. Paper profile/recipe remains unavailable in shared engine despite separate generic kardus backend ideas. That backend shortcut is not validated suitability coverage.

Validate stock quantity/units, tools, process exclusions, skill, time and complete budget range. Economic estimates need explicit per-batch costs/yield/price sources; do not manufacture missing prices or treat listing price as total batch cost without a documented conversion. Preserve assumptions and unknown values.

## Verification still needed

Backend owner must add authorization/adversarial handler tests, guarded cached/live/rule recommendation tests and real authenticated seller/admin-to-database scenarios on an isolated deployment. Test cross-owner listing/photo IDs, unauthenticated calls, rejected/blocked listings, old cached guidance, reviewer spoofing, replayed results, unknown/model-error scores and missing/conflicting evidence. Do not enable live inference or publication as a side effect of these tests. Phase17 ran no authenticated Convex roundtrip and made no deployment changes. Frontend real adapter currently rejects seller submission; wiring remains team work.
