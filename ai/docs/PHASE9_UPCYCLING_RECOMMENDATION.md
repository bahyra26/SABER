# Phase 9 upcycling recommendations and consultation

The engine matches a material lot to a versioned set of recipes. It runs synchronously in shared TypeScript and uses the Phase 8 safety and suitability assessments. The engine can operate with seller declarations and human observations while condition inference is unavailable. The four-class YOLO output can help collect a category confirmation. It supplies neither a material subtype nor a negative hazard observation.

## Knowledge base

`sisa-upcycling-kb-v1` has 25 entries.

| Category | Count | Coverage |
|---|---:|---|
| Textile | 8 | Seven crafts and one fiber sorting pathway |
| Wood | 7 | Six nonstructural craft options and one non-load-bearing furniture trim |
| Plastic | 6 | PET, HDPE, LDPE and PP processor feedstock, plus two cold-process PET crafts |
| Organic | 4 | Produce, dry leaf and coffee compost inputs, plus vermicomposting |

Each entry defines its ID, product, description, use profile, accepted material and subtype, minimum lot quantity and unit, a stock requirement, disqualifying conditions, tools, additional materials, difficulty, hands-on time when available, process overview, constraints, safety, yield unit, provenance and verification status. All entries are provisional. Minimums are initial lot screens and imply no yield. The two time ranges are planning assumptions for one small craft item and cover hands-on time only. Remaining entries have no time estimate.

The EPA sources support general compost input and recycling acceptance guidance. Their guidance does not verify these recipes, local Indonesian processor acceptance or the stated minimum quantities. Craft entries are SisaJadi design concepts with no independently tested outcomes. [EPA home composting](https://www.epa.gov/recycle/composting-home) · [EPA recycling guidance](https://www.epa.gov/recycle/how-do-i-recycle-common-recyclables)

## Filtering and safety

1. Validate the lot, evidence and buyer preferences. Use the Phase 8 handoff to derive safety from the current evidence. Callers cannot submit a safety status, suitability score, or recommendation mode as authority.
2. Stop on a block, safety review trigger or unresolved conflicting material or condition evidence. Return reasons, missing evidence and the next action. A positive block survives a contradictory denial or an approval record.
3. Match the confirmed category and any explicitly selected use or recipe. Assess each distinct use once with the Phase 8 engine. The `sisa-suitability-v1-upcycling-v1` configuration adds a PET cold-craft profile. It requires known PET, ordinary prior use, an intact bottle and evidence of no visible stains. Shredding can accept crushed PET. The furniture profile rejects a cracked offcut while a craft may use an independently checked intact portion of that lot.
4. Check subtype, same-unit quantity, recipe-specific stock evidence, conditions, tools, skill, time and budget. Use `buyer.excludedProcesses` to rule out processes such as sanding or sewing. `recipeEvidence[recipeId]` records whether the lot satisfies the entire `stockRequirement`, including local recipient confirmation for processor pathways. A positive stock confirmation cannot override independently recorded risk or disqualifying evidence. `kg` and `pcs` quantities do not convert automatically. Use stable tool names from the recipe data. With unknown skill, beginner pathways can qualify and higher difficulty requires confirmation. An absent time or budget preference leaves that preference unset.
5. Return `eligible` when both the use assessment and recipe requirements pass. Return `conditional` with missing information when the recipe still needs confirmation. Known mismatches go into `excluded` with reasons. Only eligible results carry processing instructions. If every option is conditional or excluded, the overall mode is `review_only`. Use-level scores in that mode may still be available if Phase 8 scored the use and only further recipe requirements are unresolved.

Examples of subtype IDs include `pet`, `hdpe`, `ldpe`, `pp`, `produce_scraps`, `dry_leaves`, and `coffee_grounds`. Subtype comparisons ignore case and surrounding whitespace. Verify the subtype against evidence for the actual lot. Textile crafting can use a general fabric entry after confirming the recipe's stock criteria. Textile recycling requires explicit fiber composition. No recipe uses heat to process plastic or supports food-contact, feed, medical, cosmetic, electrical, or structural applications. Visually clear material and `no_known_policy_trigger` provide no chemical or microbiological clearance.

## Ranking

`sisa-upcycling-v1` ranks eligible options with the following provisional formula. Compatibility and critical evidence are gates, since a ranking bonus should never cancel a failed requirement.

| Factor | Points | Reason |
|---|---:|---|
| Intended-use suitability | 60 × Phase 8 score / 100 | Give the material's use fit the most weight |
| Stock | 10 after passing all quantity and stock gates | Reward verified stock readiness |
| Tools | 10 / (1 + tool count) | Prefer practical recipes with fewer required tools |
| Skill | 10 for confirmed sufficient skill, 0 if unset | Reward confirmed ability |
| Budget | 10 × (1 − upper batch cost / budget), or 10 for a confirmed zero cost on a zero budget, 0 if unset | Prefer options with more room in the stated budget |

Round the sum to the nearest integer. Order eligible results by descending score, then lexicographically by recipe ID. Conditional entries follow in ID order with null rank and score. The default result cap is five. The scores are relative priorities and have no probability interpretation. An observed time preference acts as a filter. It does not convert a missing duration into zero.

## Batch economics in rupiah

Every supplied value includes `min`, `max`, `source` and `basis`. Use `source: "user"` for an entered value, `"sourced"` with a `reference` for a quote or source, and `"provisional"` for a stated scenario assumption. Omitted fields return `source: "unknown"`. Enter zero explicitly with a basis when a cost genuinely does not apply. Cost fields refer to the same batch. Document the exact amount allocated to that batch before using a listing price. Enter selling price per unit of the recipe's reported yield, in pcs or kg.

| Result | Calculation |
|---|---|
| Batch cost | Sum endpoints for material purchase, additional materials, processing, packaging and labor |
| Revenue | Multiply the low yield and low price, then high yield and high price |
| Gross surplus | Low revenue minus high cost, and high revenue minus low cost |
| Margin percent | 100 × (1 − high cost / low revenue), and 100 × (1 − low cost / high revenue). Return null if the low revenue is zero. |

A missing input leaves its dependent figures null. For example, complete cost inputs can determine whether an option fits a budget even when yield and selling price are unknown. If the range straddles the budget, the option stays conditional. If even the lower cost exceeds it, the option is excluded. The bounds use independent worst and best cases. They omit taxes, fees and other charges unless the caller includes them in an applicable batch cost. Yield, prices, costs and a positive surplus are unverified until the buyer or processor has supporting records.

## Typed use and example

`recommendUpcycling(input: UpcyclingInput): RecommendationResult` returns the mode, guardrail concerns, review requirement, evidence gaps, version IDs, per-use assessments, options and exclusions. `consultUpcycling(input: UpcyclingInput, request: ConsultationRequest): ConsultationResult` handles `products`, `easiest`, `fewest_tools`, `budget`, `additional_materials`, `missing_information` and `suitability`. Pass other questions as `{ kind: "unsupported", query }`. The budget consultation chooses the lowest upper cost among eligible options, with recommendation order breaking ties. A suitability request explicitly selects which use to evaluate.

The minimum input consists of the Phase 8 material evidence contract without `intendedUse`, plus lot quantity. Use explicit unknown or leave optional fields absent when evidence is missing. Supply actual seller and reviewer provenance at runtime. The following example assumes a synthetic lot with complete evidence.

```ts
import { riskIndicators, type Evidence } from "@/lib/ai/material-safety";
import { consultUpcycling, recommendUpcycling, type UpcyclingInput } from "@/lib/ai/upcycling";

const seller = {
  source: "seller", reportId: "demo-lot", reportedAt: "2026-12-04T09:00:00+07:00",
} as const;
const known = <T,>(value: T): Evidence<T>[] => [{ state: "known", value, provenance: seller }];
const input: UpcyclingInput = {
  material: {
    materialCategory: "textile",
    materialName: "Potongan katun",
    materialProvenance: seller,
    modelAvailability: "unavailable",
    origin: known("Sisa potong usaha jahit"),
    moisture: known("dry"),
    risks: Object.fromEntries(riskIndicators.map((risk) => [risk, known(false)])),
    observations: (["physical_damage", "visible_stains", "suspected_mold"] as const).map((label) => ({
      label,
      status: "not_observed",
      provenance: seller,
    })),
  },
  quantity: { value: 0.3, unit: "kg" },
  buyer: { tools: ["gunting kain"], skill: "beginner", goalRecipeId: "fabric-ties" },
  recipeEvidence: { "fabric-ties": known(true) },
};

const result = recommendUpcycling(input);
const consultation = consultUpcycling(input, { kind: "fewest_tools" });
```

Selected fields for this synthetic lot:

```json
{
  "recommendationMode": "ordinary",
  "safetyStatus": "no_known_policy_trigger",
  "recommendations": [{
    "id": "fabric-ties",
    "productName": "Pengikat kain serbaguna",
    "intendedUse": "textile_craft",
    "eligibility": "eligible",
    "suitabilityScore": 100,
    "rank": 1,
    "rankScore": 85,
    "economics": { "status": "incomplete", "cost": null, "grossSurplus": null }
  }]
}
```

If the lot has a declared medical hazard, the result has `recommendationMode: "blocked"`, the hazard in `safetyConcerns`, and empty `recommendations`. An unknown polymer yields conditional results with a subtype gap for otherwise plausible recipes. A lot with unresolved contamination goes directly to review without recipes.

## Frontend and Convex handoff

Render the overall mode first. For an eligible result, show product, fit reasons, rank, tool and material requirements, steps, safety limitations and economic assumptions. For conditional results, show the missing evidence and provisional status. For a block, render policy reasons and next action. Display `null` as unavailable. An invalid quantity, provenance entry or supplied assumption can raise `TypeError`. Handle that as an input validation error and retain the user's form entries. Use structured topics for consultation. Local browser results are previews.

On Convex, use explicit argument validators and authenticated access to load stored lot evidence. Construct reviewer and moderation fields from server-owned records. Keep the existing listing price and condition text until there is a confirmed batch pricing basis and structured condition evidence. Never promote model results or client flags to evidence. Recompute with server-selected rules and return a bounded structured view. Do not include private reviewer identity or raw notes in public output. This phase supplies a compatible module and leaves the schema, endpoints and moderation lifecycle in their current form. [Convex validation](https://docs.convex.dev/functions/validation) · [Convex bundling](https://docs.convex.dev/functions/bundling)

## Verification

- `pnpm test` passed 25 Phase 9 tests and all 25 Phase 8 tests. The fixtures exercise software behavior and formulas with synthetic data.
- `pnpm lint`, `pnpm typecheck` and `pnpm build` passed. It also compiled as a standalone ES2023 module without DOM or Node types.
- `pnpm exec tsc -p convex/tsconfig.json` passed and the local `pnpm exec convex run health:check` returned `ok`. The Phase 9 test suite checked result serialization with `convexToJson`. The existing local backend performed the health check and had no new recommendation endpoint.
- `ai/scripts/test_condition_pipeline.py` passed all six Python tests. `ai/scripts/validate_phase6.py --scope browser` passed real organic and plastic predictions with WebGPU and WASM in Edge, plus stale-result, retry and mobile checks.
- A separate Edge smoke test imported the emitted JavaScript modules, evaluated the synthetic textile example, answered the fewest-tools consultation and returned zero recipes after a medical-waste declaration.
- The loopback production build returned HTTP 200 for the seller upload page. It returned HTTP 404 for `/ai-test`, direct and percent-encoded ONNX URLs, labels, metadata, and both ORT assets. SHA-256 checks matched the existing Phase 4 dataset manifest, Phase 4 PyTorch checkpoint, Phase 5 ONNX model and Phase 7.3 condition checkpoint.

## Phase 10 inputs

Before marketplace integration, prepare authenticated lot and consultation input flows, validate the provisional safety policy with moderators and processors, and confirm recipe criteria with local operators. Collect locally supported costs, batch yields and processor acceptance for any economics shown beyond buyer-entered scenarios. Preserve human review of unresolved conditions, and check routing and access controls in the integrated app.
