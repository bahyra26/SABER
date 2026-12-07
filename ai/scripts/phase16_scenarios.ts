import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { assessMaterialIntelligence, assessMaterialSuitability, conditionLabels, estimateEconomics,
  knowledgeBase, materialSafetyPolicy, recommendUpcycling, riskIndicators,
  type Evidence, type MaterialAnalysis, type UpcyclingInput } from "../../src/lib/ai";
import { materialModelVersion } from "../../src/lib/materials";
import { canPublish } from "../../convex/materialIntelligence";
import type { Doc } from "../../convex/_generated/dataModel";
import { evaluateListingSafety, PROHIBITED_MATERIALS } from "../../convex/lib/rules";

const seller = { source: "seller", reportId: "phase16-synthetic", reportedAt: "2026-12-06T09:00:00+07:00" } as const;
const reviewer = { source: "human_review", reviewId: "phase16-synthetic-review", reviewerId: "synthetic-reviewer",
  reviewedAt: "2026-12-06T09:30:00+07:00" } as const;
const known = <T>(value: T): Evidence<T>[] => [{ state: "known", value, provenance: seller }];

function fixture(category: UpcyclingInput["material"]["materialCategory"] = "textile"): UpcyclingInput {
  const recipes = knowledgeBase.filter((r) => r.category === category);
  return {
    material: { materialCategory: category, materialName: "Synthetic declared production lot", materialProvenance: seller,
      modelAvailability: "unavailable", observations: conditionLabels.map((label) => ({ label, status: "not_observed", provenance: seller })),
      risks: Object.fromEntries(riskIndicators.map((risk) => [risk, known(false)])), origin: known("Synthetic producer"),
      moisture: known(category === "organic" ? "damp" as const : "dry" as const),
      storageDays: known(1), storageConditions: known("protected" as const), chemicalTreatment: known(false),
      previousPlasticUse: known("ordinary" as const),
      ...(category === "plastic" && { materialSubtype: known("PET") }),
      ...(category === "organic" && { materialSubtype: known("produce_scraps") }) },
    quantity: { value: 3, unit: category === "wood" ? "pcs" : "kg" },
    buyer: { skill: "advanced", tools: [...new Set(recipes.flatMap((r) => r.tools))] },
    recipeEvidence: Object.fromEntries(recipes.map((r) => [r.id, known(true)])), maxResults: 25,
  };
}

const use: Record<string, string> = { textile: "textile_craft", wood: "wood_non_structural_craft",
  plastic: "plastic_shredding", organic: "composting", paper: "paper_craft", unknown: "listing_review" };
function assess(input: UpcyclingInput, classification?: MaterialAnalysis) {
  const result = assessMaterialIntelligence({ material: input.material, quantity: input.quantity,
    intendedUse: use[input.material.materialCategory], classification });
  const recommendations = recommendUpcycling(input);
  return { result, recommendations };
}
function prediction(status: "completed" | "needs_review" | "error", category = "textile"): MaterialAnalysis {
  if (status === "error") return { status, code: "model_unavailable", modelVersion: materialModelVersion, analyzedAt: 1 };
  const labels = ["organic", "paper", "plastic", "textile", "wood"] as const;
  const predictedCategory = labels.find((label) => label === category) ?? "textile";
  return { status, modelVersion: materialModelVersion, analyzedAt: 1, predictedCategory,
    confidence: status === "completed" ? .96 : .4, provider: "wasm", inferenceMs: 1,
    scores: labels.map((label) => ({ category: label, confidence: label === predictedCategory ?
      status === "completed" ? .96 : .4 : status === "completed" ? .01 : .15 })) };
}
function listing(overrides: Partial<Doc<"materials">> = {}) {
  return { requestId: "phase16-synthetic", materialName: "Synthetic textile", category: "textile", quantity: 3,
    unit: "kg", createdAt: 1, status: "pending_review", sellerReport: { origin: "Synthetic producer",
      risks: Object.fromEntries(riskIndicators.map((risk) => [risk, false])) }, ...overrides } as Doc<"materials">;
}
function backendReview(classification: MaterialAnalysis) {
  return evaluateListingSafety({ category: "kain", condition: "kering", cleanliness: "bersih",
    declaredFreeOfProhibited: true,
    blacklistChecklist: Object.fromEntries(PROHIBITED_MATERIALS.map((r) => [r.key, "tidak_ada" as const])),
    clientOnnxAnalysis: classification });
}
const results: { name: string; status: string; observations?: unknown; error?: string }[] = [];
function check(name: string, action: () => unknown) {
  try { results.push({ name, status: "PASS", observations: action() }); }
  catch (error) { results.push({ name, status: "FAIL", error: error instanceof Error ? error.message : String(error) }); }
}

for (const category of ["textile", "wood", "paper", "plastic", "organic"] as const) {
  check(`${category}_declared_production_leftovers`, () => {
    const { result, recommendations } = assess(fixture(category), prediction("completed", category));
    const actionable = recommendations.recommendations.filter((r) => r.eligibility === "eligible");
    assert(recommendations.recommendations.every((r) => r.materialCompatibility.category === category));
    for (const item of actionable) {
      assert.deepEqual(item.tools, knowledgeBase.find((r) => r.id === item.id)?.tools);
      assert(item.processingOverview.length && item.processingConstraints.length);
      assert(item.reasons.length && item.provenance.basis);
      assert.equal(item.economics.grossSurplus, null);
    }
    if (category === "paper") { assert.equal(actionable.length, 0); assert.equal(result.suitability?.score, null); }
    else assert(actionable.length > 0);
    assert.equal(canPublish(listing(), materialSafetyPolicy.version), false);
    return { safety: result.safety.status, suitability: result.suitability?.status, score: result.suitability?.score,
      actionable: actionable.map((r) => r.id), paper_coverage_missing: category === "paper", auto_publish: false };
  });
}
for (const object of ["shoe", "electronic_device", "mixed_material_object", "unclear_photograph"]) {
  check(object, () => {
    const { result, recommendations } = assess(fixture("unknown"));
    assert.equal(result.suitability?.score, null); assert.equal(recommendations.recommendations.length, 0);
    assert.equal(result.manualReviewRequired, true);
    const blocked = fixture("unknown"); blocked.material.risks.prohibited_material = known(true);
    assert.equal(assess(blocked).result.safety.status, "blocked");
    return { routing: "isolated proposed policy keeps category unknown until confirmation", safety: result.safety.status,
      manual_review: result.manualReviewRequired, actionable: 0, unsupported_does_not_bypass_safety: true };
  });
}
check("declared_prohibited_material", () => {
  const input = fixture(); input.material.risks.prohibited_material = known(true);
  const { result, recommendations } = assess(input, prediction("completed"));
  assert.equal(result.safety.status, "blocked"); assert.equal(recommendations.recommendations.length, 0);
  const row = listing({ status: "approved", approvedSafetyPolicyVersion: materialSafetyPolicy.version,
    sellerReport: { origin: "Synthetic", risks: { prohibited_material: true } } });
  assert.equal(canPublish(row, materialSafetyPolicy.version), false);
  return { safety: result.safety.status, actionable: 0, cannot_publish_even_with_approved_status: true };
});
check("missing_seller_declaration", () => {
  const input = fixture(); input.material.risks = {};
  const { result, recommendations } = assess(input);
  assert.equal(result.safety.status, "needs_review"); assert.equal(recommendations.recommendations.length, 0);
  assert.equal(canPublish(listing({ sellerReport: undefined }), materialSafetyPolicy.version), false);
  return { safety: result.safety.status, missing: result.missingInformation, actionable: 0 };
});
check("contradictory_condition_evidence", () => {
  const input = fixture(); input.material.observations = [...input.material.observations,
    { label: "physical_damage", status: "observed", provenance: reviewer }];
  const { result, recommendations } = assess(input);
  assert.equal(result.suitability?.score, null); assert(result.conflicts.includes("physical_damage"));
  assert(recommendations.recommendations.every((r) => r.processingOverview.length === 0));
  return { score: null, conflicts: result.conflicts, manual_review: result.manualReviewRequired };
});
check("model_unavailable_with_declared_evidence", () => {
  const failed = prediction("error"); const { result } = assess(fixture(), failed);
  assert.equal(result.conditionModelStatus, "unavailable");
  assert.equal(result.classification?.status, "error");
  const backend = backendReview(failed); assert.equal(backend.decision, "tinjau_prioritas");
  assert.equal(canPublish(listing(), materialSafetyPolicy.version), false);
  return { safety: result.safety.status, classification: failed.status, backend_decision: backend.decision,
    evidence_scope: "Safety rules use seller evidence; inference failure provides no safety clearance" };
});
check("low_confidence_prediction", () => {
  const low = prediction("needs_review"); const backend = backendReview(low);
  assert.equal(backend.decision, "tinjau_prioritas");
  const { result, recommendations } = assess(fixture("unknown"), low);
  assert.equal(result.suitability?.score, null); assert.equal(recommendations.recommendations.length, 0);
  return { backend_decision: backend.decision, proposed_unconfirmed_category: "unknown", actionable: 0 };
});
check("admin_rejection", () => {
  const input = fixture(); input.material.moderation = { status: "rejected", recordId: "synthetic-admin-rejection" };
  const { result, recommendations } = assess(input);
  assert.equal(result.safety.status, "blocked"); assert.equal(recommendations.recommendations.length, 0);
  assert.equal(canPublish(listing({ status: "rejected" }), materialSafetyPolicy.version), false);
  return { safety: result.safety.status, actionable: 0, auto_publish: false };
});
check("seller_correction_cannot_approve", () => {
  const { result } = assess(fixture(), prediction("completed", "wood"));
  assert.equal(result.sellerCorrected, true); assert.equal(result.confirmedCategory, "textile");
  assert.equal(canPublish(listing(), materialSafetyPolicy.version), false);
  return { corrected: true, admin_gate_still_required: true };
});
check("inactive_condition_model_evidence_ignored", () => {
  const input = fixture(); input.material.observations = conditionLabels.map((label) => ({ label,
    status: "not_observed", provenance: { source: "model", modelVersion: "inactive-failed-model",
      photoId: "synthetic", assessedAt: seller.reportedAt, provider: "wasm" } }));
  const result = assessMaterialSuitability({ ...input.material, intendedUse: "textile_craft" });
  assert.equal(result.score, null); assert(result.missingInformation.some((r) => r.field === "physical_damage"));
  return { score: result.score, missing: result.missingInformation, model_did_not_fill_condition_evidence: true };
});
check("economic_estimates_are_explicit_synthetic_assumptions", () => {
  const amount = (min: number, max = min) => ({ min, max, source: "provisional" as const, basis: "Synthetic scenario; no market data" });
  const estimate = estimateEconomics({ materialPriceIdr: amount(100), additionalMaterialsIdr: amount(20),
    processingIdr: amount(30), packagingIdr: amount(10), laborIdr: amount(40),
    saleableYield: amount(2, 3), sellingPriceIdrPerUnit: amount(150, 200) }, "pcs");
  assert.deepEqual(estimate.cost, { min: 200, max: 200 }); assert.deepEqual(estimate.revenue, { min: 300, max: 600 });
  assert.deepEqual(estimate.grossSurplus, { min: 100, max: 400 });
  assert.equal(estimateEconomics({}, "pcs").revenue, null);
  assert(estimate.limitations && estimate.assumptions.every((r) => r.source === "provisional"));
  return { ...estimate, financial_outcomes_verified: false };
});
const categoryCoverage = Object.fromEntries(["paper", "textile", "wood", "plastic", "organic"].map((category) =>
  [category, knowledgeBase.filter((r) => r.category === category).map((r) => r.id)]));
const output = { scope: "Synthetic fixtures against existing pure business functions; no live application integration",
  passed: results.filter((r) => r.status === "PASS").length, failed: results.filter((r) => r.status === "FAIL").length,
  scenarios: results, recipe_coverage: categoryCoverage,
  limitations: ["Proposed image-policy routing is isolated and not wired to application entrypoints",
    "Paper has no suitability profile or recipe; no coverage invented", "Publication checks are pure predicates and mocked regressions, not a deployed backend"] };
writeFileSync(process.argv[2], JSON.stringify(output, null, 2));
console.log(JSON.stringify({ passed: output.passed, failed: output.failed, recipe_coverage: categoryCoverage }));
if (output.failed) process.exitCode = 1;
