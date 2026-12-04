# Phase 8 material suitability and policy guardrails

Phase 8 adds a deterministic TypeScript assessment for a material lot and a specific intended use. It runs with seller declarations and human observations even when condition inference is unavailable. The score estimates fit to a configured use profile. It is provisional and does not certify safety, legal compliance, or material quality. [Suitability engine](../../src/lib/ai/material-suitability.ts) · [Policy engine](../../src/lib/ai/material-safety.ts)

## Evidence and results

| Input | How it is used |
|---|---|
| Confirmed category, material name and intended use | Selects a profile. Category is seller- or reviewer-confirmed. Unknown category or a null name leaves critical evidence missing. Use `unknown` for an unconfirmed category. |
| Origin, material subtype, storage duration and conditions, reported moisture | Typed, provenance-bearing evidence entries. Profiles declare the process requirements they use. A polymer code is explicit information supplied by the seller or reviewer. |
| Condition observations | Reuses the Phase 7.3 contract. Seller and human observations count. Model observations may be retained as context and contribute no scores or guardrail decisions. |
| Risk indicators and material-specific history | Structured seller statements or reviewer observations, including potentially contaminated material, previous plastic use, and wood chemical treatment. |
| Moderation record | A supplied trusted rejection blocks. Approval cannot cancel a risk trigger. Only the server should attach this field. |

An evidence entry has a source and timestamp. `known` boolean values distinguish presence from absence. Explicit `unknown` and `not_assessed` remain unresolved. Conflicting known observations are surfaced with both sources and no score. A seller statement and a reviewer observation on the same lot can disagree. The reviewer workflow should reconcile lot, photo and time before updating evidence. Recognized model observations, including negative predictions, never resolve gaps. The Phase 7.3 checkpoint is research-only. [Condition contract](../../src/lib/ai/material-condition.ts) · [Condition recovery report](PHASE73_CONDITION_MODEL_RECOVERY.md)

The result carries the score or null, intended use, status, safety decision, factors and their evidence references, positive and negative reasons, gaps and conflicts, evidence completeness, review requirement, policy and scoring versions, and limitations. Malformed declared values fail with a `TypeError`. Use an explicit unknown state for valid incomplete inputs.

## Guardrails

The current listing workflow requires moderator approval. It does not contain a formal prohibited-material catalog. `sisa-safety-v1` is a provisional application policy for review before enforcement.

| Outcome | Triggers |
|---|---|
| `blocked` | Declared or reviewer-observed medical waste, sharps, hazardous chemical residue, prohibited-material designation, known prior medical use of plastic, or a trusted moderator rejection. A contradictory denial cannot cancel a positive block trigger. |
| `needs_review` | Unknown chemical container, potential contamination, another reported safety concern, uncertain or missing declarations, wood chemical treatment, prior chemical use of plastic, unresolved applicable history, or specialist-only use such as food, animal feed or structural applications. |
| `no_known_policy_trigger` | The structured risk checklist and applicable history resolve without a configured trigger. This records the available declarations and review evidence. |

The seven base risk indicators must each have known evidence for a clear guardrail. A missing or contradictory critical statement requires review. Blocked assessments have no numerical score, even if all four factors would otherwise be favorable. Confirming a category, changing a classification confidence, or supplying an approval record cannot override a block.

This policy engine operates on declarations and reviewer evidence. The YOLO material model predicts four broad categories. The visual condition taxonomy, a clear-looking image, and the absence of a visible defect cannot establish chemical or microbiological safety. **The Phase 8 engine is not connected to listing submission or publication.** The existing owner and moderator controls still govern the live workflow. [Listing moderation](PHASE6_SELLER_UPLOAD_INTEGRATION.md#convex-schema-and-authorization)

## Use profiles and provisional formula

| Material | Supported uses | Main rules |
|---|---|---|
| Organic | Composting, other nonfood use | Require storage duration, storage conditions, reported moisture and decay observation. Visible decay can still fit composting. Other nonfood use discounts decay. Apply provisional storage review thresholds of seven days for composting and three for the nonfood profile. |
| Textile | Craft, recycling | Stains reduce fit. Tears can affect craft use. Fabric cut edges alone do not imply damage. The recycling profile reserves its processing points when fiber composition is missing. |
| Wood | Nonstructural craft, nonstructural furniture components | Require treatment history, moisture, protected/exposed storage, damage and decay observations. Confirmed cracking or breakage rules out the furniture profile even if the numerical sum reaches its threshold. Treated wood requires review. |
| Plastic | Shredding | Require previous-use history, reported moisture, condition and a declared polymer supported by the profile (PET, HDPE, LDPE, PP). Crushed shape does not reduce shredding fit under this profile. Confirm acceptance with the actual processor before use. |

`sisa-suitability-v1` applies weights of **40** for use compatibility, **25** for physical condition, **20** for moisture and storage, and **15** for processing requirements and traceability. Compatibility has the largest weight because the intended use determines whether the other factors matter. Physical condition is next, then storage and processing. These are engineering choices for an initial rule set. They have no scientific calibration.

For a complete, clear assessment, each factor has a grade from 0 to 1. The score is the rounded weighted sum expressed on a 0–100 scale. A confirmed category mismatch gives 0. Multiple penalties in the same factor use the minimum grade so related observations do not multiply penalties. The moisture-storage grade takes the minimum of applicable moisture, exposure and age grades. Unknown critical evidence produces null, and named optional gaps never add points. Evidence completeness counts resolved required fields separately.

Status precedence is `blocked`, `needs_review` for positive review triggers or contradictions, `insufficient_information` for critical gaps, then a use decision. An unsupported use returns `not_recommended_for_intended_use` with a null score when critical evidence is otherwise complete. A compatible profile with a score of at least 75 yields `suitable_candidate`; lower scores or explicit incompatibility yield `not_recommended_for_intended_use`. Server-owned configuration can choose different use profiles, weights and thresholds. Bump both version strings as applicable when changing scoring or policy rules.

| Example from synthetic tests | Score | Suitability and safety |
|---|---:|---|
| Decomposed vegetable scraps for composting, with damp moisture, protected storage and complete negative risk declarations | 100 | `suitable_candidate`, `no_known_policy_trigger` |
| Same profile with storage duration missing | null | `insufficient_information`, with a named storage gap |
| Crushed PET from ordinary prior use, with complete favorable evidence | 100 | `suitable_candidate` for the shredding profile |
| Cracked wood intended for furniture, otherwise favorable | 75 | `not_recommended_for_intended_use` |
| Declared medical waste, otherwise favorable | null | `blocked`, with the policy reason and provenance |

## Convex integration

The new modules have no browser, ONNX, network, time-of-execution, or Node API dependencies. Both the app and a Convex function can invoke the same pure calculation. A future Convex function can:

1. Validate request fields using `args` and supported unions or literals. Check identity and ownership before reading or writing listing evidence. Take reviewer and moderation provenance from trusted records.
2. Construct the typed input using stored evidence. Existing listing condition text must remain free text until structured observations exist. Never translate a missing field into a negative risk statement.
3. Run the server-selected ruleset and use its result for server-side moderation decisions. Treat a client score only as a preview. Recompute before any future publish operation that depends on it. Keep the existing moderator authorization and status transitions.
4. Limit any public view to approved listing data and appropriate assessment summaries. Keep internal reviewer identifiers and detailed evidence in authorized views.

There is no Convex schema migration or new mutation in Phase 8. The local Convex health query and TypeScript compatibility checks exercise the existing backend and shared module boundaries. They do not represent a deployed enforcement test. [Convex argument validation](https://docs.convex.dev/functions/validation) · [Convex function identity](https://docs.convex.dev/auth/functions-auth)

## Phase 9 handoff

`prepareUpcyclingInput` builds a recommendation input from a fresh assessment, material and quantity. It carries condition evidence, intended use, suitability and safety, gaps and processing constraints. `ordinary` is limited to suitable candidates. `review_only` limits the next phase to evidence requests or review guidance. `blocked` suppresses ordinary recommendations and provides no processing constraints for the blocked material. Phase 9 should use the server-derived mode and retain the distinction between provisional use fit and acceptance by a processor. The observed evidence may be entered without a condition model.

## Verification

- `pnpm test` ran 25 synthetic TypeScript tests for profiles, null scores, policy conflicts, blocked precedence, provenance and the Phase 9 handoff. The fixtures do not measure real-world accuracy or safety.
- `pnpm typecheck`, `pnpm lint` and `pnpm build` passed. The Convex TypeScript project and the shared module compiled independently. Local `health:check` returned `ok`.
- All six existing Python condition pipeline tests passed. The existing Edge regression passed with real organic and plastic predictions on WebGPU and WASM. It also passed fallback, stale-image, retry and mobile checks.
- The seller page returned HTTP 200 on a loopback production build. Direct and percent-encoded model URLs and the ORT WASM asset returned HTTP 404. The original classifier and condition recovery checkpoint hashes matched the prior artifacts.
