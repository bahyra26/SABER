import assert from "node:assert/strict";
import test from "node:test";
import { writeFileSync } from "node:fs";
import { createAiAnalysis, toClientOnnxAnalysis } from "../../src/lib/ai/analysis-contract";
import { validateMaterialModelMetadata, verifyMaterialModelBytes } from "../../src/lib/ai/material-model";
import { demoInput } from "../../src/app/ai-test/demo-input";
import type { MaterialAnalysis } from "../../src/lib/ai/material-classifier";
import { materialModelVersion } from "../../src/lib/materials";
import { assessClassification } from "../../src/lib/ai/classification-policy";

const labels = ["organic", "paper", "plastic", "textile", "wood"];
const metadata = { version: materialModelVersion, input: { name: "images", shape: [1, 3, 224, 224], dtype: "float32" },
  output: { name: "output0", shape: [1, 5], kind: "probabilities" }, preprocessing: { short_edge: 224 } };
const classification: MaterialAnalysis = { status: "completed", modelVersion: materialModelVersion, analyzedAt: 1796605200000,
  predictedCategory: "textile", confidence: .96, provider: "wasm", inferenceMs: 10,
  scores: labels.map((category) => ({ category: category as "textile", confidence: category === "textile" ? .96 : .01 })) };
const fixture = (category: Parameters<typeof demoInput>[0]["category"] = "textile") => demoInput({ scenario: "textile", category,
  damage: "not_observed", risk: "none", missingStorage: false, missingOrigin: false, showEconomics: false });

test("exact class order, version and tensor metadata required", () => {
  validateMaterialModelMetadata(labels, metadata);
  for (const [classes, spec] of [[labels.toReversed(), metadata], [labels, { ...metadata, version: "phase12-ood-v1" }],
    [labels, { ...metadata, input: { ...metadata.input, shape: [1, 3, 640, 640] } }], [labels, null]]) {
    assert.throws(() => validateMaterialModelMetadata(classes, spec));
  }
});
test("corrupt and same-size substituted models fail integrity", async () => {
  await assert.rejects(verifyMaterialModelBytes(new ArrayBuffer(1)), /size/);
  await assert.rejects(verifyMaterialModelBytes(new ArrayBuffer(6157906)), /checksum/);
});
test("new envelope preserves legacy output and cannot publish", () => {
  const payload = createAiAnalysis({ analysisId: "synthetic-phase17-example", materialInput: fixture(),
    intendedUse: "textile_craft", classification });
  assert.equal(payload.legacy.classification, classification);
  assert.equal(payload.aiSchemaVersion, "saber-ai-analysis-v1");
  assert.equal(payload.publication.autoPublish, false);
  assert.equal(payload.publication.adminReviewRequired, true);
  assert.equal(payload.activation.experimentalModels, "inactive");
  assert.ok(payload.conditionEvidence.observations.every((item) => item.provenance.source === "seller"));
  writeFileSync("ai/experiments/phase17-integration-v1/example_analysis.json", JSON.stringify(payload, null, 2));
  writeFileSync("ai/experiments/phase17-integration-v1/example_client_onnx.json", JSON.stringify(toClientOnnxAnalysis(classification), null, 2));
});
test("SABER adapter strips unsupported fields including error code", () => {
  assert.deepEqual(Object.keys(toClientOnnxAnalysis(classification)).sort(),
    ["modelVersion", "status", "analyzedAt", "predictedCategory", "confidence", "scores", "provider", "inferenceMs"].sort());
  assert.deepEqual(toClientOnnxAnalysis({ status: "error", modelVersion: materialModelVersion, analyzedAt: 1, code: "invalid_image" }),
    { status: "error", modelVersion: materialModelVersion, analyzedAt: 1 });
});
test("paper coverage explicitly unavailable without invented score or recipe", () => {
  const payload = createAiAnalysis({ analysisId: "paper", materialInput: fixture("paper"), intendedUse: "paper_reuse" });
  assert.deepEqual(payload.coverage, { suitability: "unavailable", upcycling: "unavailable" });
  assert.equal(payload.legacy.suitability?.score, null);
  assert.deepEqual(payload.upcycling.recommendations, []);
});
test("seller correction and unknown category preserve prediction", () => {
  const corrected = createAiAnalysis({ analysisId: "corrected", materialInput: fixture("wood"), classification });
  assert.equal(corrected.legacy.sellerCorrected, true);
  assert.equal(corrected.predictedCategory, "textile");
  const unknown = createAiAnalysis({ analysisId: "unknown", materialInput: fixture("unknown"), classification });
  assert.ok(unknown.reviewActions.includes("confirm_material_category"));
  assert.deepEqual(unknown.upcycling.recommendations, []);
});
test("missing, conflicting, blocked and admin rejected evidence cannot provide actionable recipes", () => {
  const missing = fixture(); missing.material.risks = {};
  const conflict = demoInput({ scenario: "textile", category: "textile", damage: "not_observed", risk: "conflicting",
    missingStorage: false, missingOrigin: false, showEconomics: false });
  const blocked = fixture(); blocked.material.risks.medical_waste = [{ state: "known", value: true,
    provenance: { source: "seller", reportId: "synthetic", reportedAt: "2026-12-07T00:00:00Z" } }];
  const rejected = fixture(); rejected.material.moderation = { status: "rejected", recordId: "synthetic-admin-rejection" };
  for (const materialInput of [missing, conflict, blocked, rejected]) {
    const result = createAiAnalysis({ analysisId: "adversarial", materialInput, classification });
    assert.ok(result.upcycling.recommendations.every((item) => item.processingOverview.length === 0));
    assert.equal(result.publication.autoPublish, false);
  }
});
test("model failure does not fabricate confidence, condition or economics", () => {
  const payload = createAiAnalysis({ analysisId: "failure", materialInput: fixture(), classification: {
    status: "error", code: "inference_failed", modelVersion: materialModelVersion, analyzedAt: 1 } });
  assert.equal(payload.modelAvailability, "not_established");
  assert.equal(payload.rawModelConfidence, null);
  assert.equal(payload.conditionEvidence.modelStatus, "unavailable");
  assert.ok(payload.upcycling.recommendations.every((item) => item.economics.cost === null));
});
test("low, tied and malformed scores require review", () => {
  for (const scores of [[.2, .2, .2, .2, .2], [.02, .48, .46, .02, .02], [.1, .1, .1, .6, .1], [NaN, 0, 0, 1, 0]]) {
    const ranked = labels.map((category, i) => ({ category: category as "textile", confidence: scores[i] })).sort((a, b) => b.confidence - a.confidence);
    assert.equal(assessClassification({ modelVersion: materialModelVersion, predictedCategory: ranked[0].category,
      confidence: ranked[0].confidence, scores: ranked }).status, "needs_review");
  }
});
