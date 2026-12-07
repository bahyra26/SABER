# SABER AI backend remediation tickets

Status: OPEN, release blocking. Owner: backend team. AI engineering supplies source evidence and executable red regressions; no backend authorization/schema/business logic was changed. Current results:3 PASS,14 FAIL,2 NOT_TESTED in mock/RPC preparation. No authenticated deployment exploit or real database test is claimed.

## SABER-AI-18-A: bind AI writes to authenticated owner, listing and photo revision

Source: `convex/ai.ts:analyzeMaterial` around line275; `convex/aiInternal.ts:resolveUserAndRateLimit`, `getStorageUrls` and `saveAiResultOnListing`. Lower-trust input is a caller's listingId/photo inputs/client prediction; affected resource is a listing that may belong to another seller. Authentication returns a user ID but the save path does not bind it to the target. Quota15/hour is not authorization. Missing targets silently succeed; replay, old-photo results and duplicate submissions lack a server-bound association/idempotency key.

Backend implementation responsibilities:

1. Derive actor from the authenticated server session and verify role, target listing existence, owner and allowed listing state before processing. Reject unauthorized or missing targets consistently without disclosing another owner's private record.
2. Validate every storage/photo reference against the owned listing and current photo revision. Bind a server-issued analysis/request identity to that actor, listing and photo snapshot/revision; verify again atomically before writing. Arbitrary URLs or a client-provided owner/hash alone must not establish ownership or association.
3. Preserve immutable original prediction/version/scores separately from seller correction and trusted reviewer evidence. Client predictions remain advisory and may be forged even when a request is correctly associated; binding does not attest that browser inference truly ran. Recompute safety server-side and preserve admin gates.
4. Reject stale/replayed results for unrelated/replaced photos. Implement explicit idempotency semantics for duplicate request IDs: same authorized request has one logical write/quota effect, changed target/content conflicts are rejected. Address concurrency and retries in transactions.
5. Choose required persistence changes with schema owner as a separate authorized change. Phase18 added none. Do not create fake analysis/photo/owner fields only in a test to claim the live API already supports them.

Acceptance: A1 own listing succeeds and preserves manual category/raw prediction; A2 cross-owner write rejected with no target write; A3 invalid session rejected; A4 nonexistent target explicitly rejected; A5 forged owner field rejected at actual RPC while owner is derived server-side; A6 unrelated listing/photo replay rejected; A7 replacement invalidates prior result; A8 duplicate rejected or idempotent without extra write/quota effect; A9 malformed Convex ID rejected by deployed RPC validation. A5/A9 currently require actual authenticated RPC tests. Add owned/unowned photo and concurrent-update tests during remediation.

## SABER-AI-18-B: guard recommendations before cache, generation and persistence

Source: `convex/ai.ts:generateUpcycling` around line416, `consultUpcycling` including kardus branch, and `aiInternal.getListingForAi` / `saveUpcyclingCache`. Anonymous callers can request a listing's generated/cached ideas without a public visibility/safety gate. A stored favorable flag is not authoritative: the existing policy recomputes diblokir for the conflicting checklist fixture, but the action does not invoke that guard before guidance.

Backend implementation responsibilities:

1. Establish one current server visibility/authorization predicate. Public recommendations require the actual marketplace's approved/current `terbit`, positive stock and nonexpired policy; rejected, pending, withdrawn, expired and out-of-stock listings must not expose public actionable guidance. If private seller previews are supported, require ownership and return an explicitly restricted review result rather than public instructions.
2. Recompute safety from authoritative declarations, checklist, condition and admin evidence. Missing/conflicting evidence requires review. Blocked material receives no actionable recipe or process. Client flags, confidence, corrections and stored stale clear flags cannot relax the gate.
3. Apply the guard before returning an existing cache and before all rule/live-model/consultation paths, including special paper/kardus handling. Tie cache validity to listing/photo/evidence/policy revisions and invalidate on rejection, safety changes, expiration or stock changes. Recheck before cache persistence to handle concurrent changes.
4. Do not synthesize favorable chemical-treatment/history declarations from category defaults. Generic kardus ideas are not reviewed suitability coverage. Keep unsupported shared paper profile/recipe unavailable until separately approved.
5. Keep no-paid-service mode explicit for local testing. Existing AI_MODE defaults live and uses Gemini when a key is configured; do not call it or alter production configuration as part of this remediation test.

Acceptance: B1 blocked, B2 rejected, B3 pending, B4 missing declarations, B5 contradictory checklist/stale clear flag, B7 expired, B8 withdrawn, B9 out-of-stock and B10 blocked with old cache deny public actionable guidance and forbidden cache writes. B6 approved/current/complete inputs may return only policy-eligible provisional recommendations. Verify anonymous and unauthorized users, stale caches, force refresh, all provider branches and client override attempts against real backend policy.

## Regression commands and evidence

```powershell
node node_modules/typescript/bin/tsc --strict --skipLibCheck --target ES2023 --module commonjs --esModuleInterop --allowJs --outDir node_modules/.cache/phase18-security convex/_generated/api.js convex/_generated/server.js ai/scripts/test_phase18_security.ts
node node_modules/.cache/phase18-security/ai/scripts/test_phase18_security.js
```

Current expected command exit is1 because14 acceptance cases fail. After the real fixes, these acceptance expectations must pass; do not invert assertions or change failed cases into successful "gap detected" tests. Handler fixtures exercise current actual auth/rule/internal code with an in-memory DB; they bypass Convex RPC validators and do not prove deployment security. Use [case ledger](../experiments/phase18-final-validation-v1/security_regressions.json) and [Phase18 validation report](PHASE18_FINAL_VALIDATION_REPORT.md).

After implementing fixes, backend owner must run actual isolated seller/admin/buyer authentication, upload, photo association, persistence, revision/replay/concurrency, moderation, visibility and unauthorized recommendation scenarios. Record exact deployment/account ownership, source hashes, policy versions and sanitized results; do not touch production records, publish artifacts or enable production activation. The current backend listener is unavailable and the real frontend submission adapter is unimplemented, so the complete authenticated chain is BLOCKED.
