import assert from "node:assert/strict";
import { test } from "node:test";
import type { Doc } from "../convex/_generated/dataModel";
import { canPublish, listingGuard, policyActive } from "../convex/materialIntelligence";
import { demoInput, demos, type DemoScenario } from "../src/app/ai-test/demo-input";
import { assessMaterialIntelligence, materialCapabilities, materialSafetyPolicy, recommendUpcycling,
  type MaterialAnalysis } from "../src/lib/ai";

function run(scenario: DemoScenario, overrides: Partial<Parameters<typeof demoInput>[0]> = {}) {
  const input = demoInput({
    scenario, category: scenario, damage: ["wood", "plastic"].includes(scenario) ? "observed" : "not_observed",
    risk: "none", missingStorage: false, missingOrigin: false, showEconomics: false, ...overrides,
  });
  return { assessment: assessMaterialIntelligence({ ...input, intendedUse: demos[scenario].use }),
    recommendations: recommendUpcycling(input), input };
}

test("manual correction preserves advisory classification and works without condition inference", () => {
  const { input } = run("textile");
  const classification: MaterialAnalysis = {
    modelVersion: materialCapabilities.materialClassification.modelVersion, status: "completed",
    analyzedAt: 1, predictedCategory: "wood", confidence: .95, scores: [], inferenceMs: 10, provider: "wasm",
  };
  const result = assessMaterialIntelligence({ ...input, classification, intendedUse: "textile_craft" });
  assert.equal(result.classification, classification);
  assert.equal(result.confirmedCategory, "textile");
  assert.equal(result.sellerCorrected, true);
  assert.equal(result.conditionModelStatus, "unavailable");
  assert.equal(result.suitability?.score, 100);
});

test("textile offcuts yield an eligible option with unknown economics", () => {
  const { recommendations } = run("textile");
  const item = recommendations.recommendations[0];
  assert.equal(item.id, "fabric-ties");
  assert.equal(item.eligibility, "eligible");
  assert.equal(item.economics.grossSurplus, null);
});

test("cracked wood is unsuitable for furniture with mosaic as an alternative", () => {
  const { assessment, recommendations } = run("wood");
  assert.equal(assessment.suitability?.status, "not_recommended_for_intended_use");
  assert.equal(recommendations.recommendations[0].id, "wood-mosaic");
  assert.equal(recommendations.recommendations[0].eligibility, "eligible");
});

test("confirmed PET recycles with known history and stops at unknown contamination", () => {
  assert.equal(run("plastic").recommendations.recommendations[0].id, "recycle-pet");
  const { assessment, recommendations } = run("plastic", { risk: "unknown" });
  assert.equal(assessment.safety.status, "needs_review");
  assert.equal(recommendations.recommendations.length, 0);
});

test("composting uses known storage and requests unknown storage information", () => {
  assert.equal(run("organic").assessment.suitability?.score, 100);
  const { assessment, recommendations } = run("organic", { missingStorage: true });
  assert.equal(assessment.suitability?.score, null);
  assert(recommendations.requiredInformation.some(({ field }) => field === "storageDays"));
});

test("declared medical and chemical hazards suppress directions and costs", () => {
  for (const risk of ["medical_waste", "hazardous_chemical_residue"] as const) {
    const { assessment, recommendations } = run("textile", { risk, showEconomics: true });
    assert.equal(assessment.safety.status, "blocked");
    assert.equal(recommendations.recommendationMode, "blocked");
    assert.deepEqual(recommendations.recommendations, []);
  }
});

test("conflicting safety reports and unknown origin stay in review", () => {
  const conflict = run("textile", { risk: "conflicting" });
  assert(conflict.assessment.conflicts.includes("risk.potential_contamination"));
  assert.equal(conflict.recommendations.recommendationMode, "review_only");
  const origin = run("textile", { missingOrigin: true });
  assert(origin.recommendations.requiredInformation.some(({ field }) => field === "origin"));
  assert.equal(origin.recommendations.recommendationMode, "review_only");
});

test("economic demo uses explicit provisional batch inputs", () => {
  const { recommendations } = run("textile", { showEconomics: true });
  const { economics } = recommendations.recommendations[0];
  assert.deepEqual(economics.cost, { min: 20_000, max: 21_000 });
  assert.deepEqual(economics.grossSurplus, { min: -6_000, max: 30_000 });
  assert(economics.assumptions.every(({ source }) => source === "provisional"));
});

test("public visibility requires approved current policy and trustworthy current evidence", () => {
  const policy = materialSafetyPolicy.version;
  const row = {
    requestId: "synthetic", materialName: "Synthetic offcut", category: "textile", quantity: 1, unit: "kg",
    status: "approved", createdAt: 1, approvedSafetyPolicyVersion: policy,
    sellerReport: { origin: "Synthetic source", risks: Object.fromEntries(
      ["medical_waste", "sharps", "hazardous_chemical_residue", "unknown_chemical_container", "potential_contamination",
        "prohibited_material", "other_safety_concern"].map((risk) => [risk, false])),
    },
  } as Doc<"materials">;
  assert.equal(policyActive(undefined), false);
  assert.equal(canPublish(row, undefined), false);
  assert.equal(canPublish(row, "other-version"), false);
  assert.equal(canPublish(row, policy), true);
  assert.equal(canPublish({ ...row, status: "pending_review" }, policy), false);
  assert.equal(canPublish({ ...row, approvedSafetyPolicyVersion: undefined }, policy), false);
  assert.equal(canPublish({ ...row, category: "unknown" }, policy), false);
  const corrected = { ...row, reviewerReport: {
    actor: "trusted-reviewer", recordedAt: 2, report: { risks: { medical_waste: true } },
  } };
  assert.equal(listingGuard(corrected).status, "blocked");
  assert.equal(canPublish(corrected, policy), false);
});
