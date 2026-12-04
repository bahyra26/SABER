import assert from "node:assert/strict";
import { test } from "node:test";
import type { ConditionLabel, ConditionObservation } from "../src/lib/ai/material-condition";
import { assessMaterialSafety, riskIndicators, type Evidence, type EvidenceProvenance } from "../src/lib/ai/material-safety";
import { assessMaterialSuitability as assess, prepareUpcyclingInput, suitabilityRules,
  type MaterialSuitabilityInput } from "../src/lib/ai/material-suitability";

const seller = { source: "seller", reportId: "synthetic-seller", reportedAt: "2026-12-04T09:00:00+07:00" } as const;
const reviewer = { source: "human_review", reviewId: "synthetic-review", reviewerId: "synthetic-reviewer",
  reviewedAt: "2026-12-04T09:15:00+07:00" } as const;

function known<T>(value: T, provenance: EvidenceProvenance = seller): [Evidence<T>] {
  return [{ state: "known", value, provenance }];
}

function observation(label: ConditionLabel, observed = false, provenance: EvidenceProvenance = seller): ConditionObservation {
  return { label, status: observed ? "observed" : "not_observed", provenance };
}

function fixture(overrides: Partial<MaterialSuitabilityInput> = {}): MaterialSuitabilityInput {
  return {
    materialCategory: "organic", materialName: "Potongan sayur", intendedUse: "composting",
    materialProvenance: seller, modelAvailability: "not_run", observations: [observation("visible_decay")],
    risks: Object.fromEntries(riskIndicators.map((risk) => [risk, known(false)])),
    origin: known("Sisa persiapan sayur"), storageDays: known(2), storageConditions: known("protected"),
    moisture: known("damp"), ...overrides,
  };
}

function plastic(overrides: Partial<MaterialSuitabilityInput> = {}) {
  return fixture({
    materialCategory: "plastic", intendedUse: "plastic_shredding", materialName: "Botol remuk",
    previousPlasticUse: known("ordinary"), materialSubtype: known("PET"), moisture: known("dry"),
    observations: [observation("physical_damage", true)], ...overrides,
  });
}

function wood(overrides: Partial<MaterialSuitabilityInput> = {}) {
  return fixture({
    materialCategory: "wood", materialName: "Potongan papan", intendedUse: "wood_non_structural_craft",
    chemicalTreatment: known(false), moisture: known("dry"),
    observations: [observation("physical_damage"), observation("visible_decay")], ...overrides,
  });
}

test("ordinary organic compost candidate has complete evidence", () => {
  const result = assess(fixture());
  assert.equal(result.status, "suitable_candidate");
  assert.equal(result.score, 100);
  assert.equal(result.safety.status, "no_known_policy_trigger");
  assert.equal(result.evidenceCompleteness.required, result.evidenceCompleteness.resolved);
});

test("visible decay can be compatible with composting", () => {
  const result = assess(fixture({ observations: [observation("visible_decay", true)] }));
  assert.equal(result.score, 100);
  assert.match(result.positiveFactors.join(" "), /Penguraian/);
});

test("unknown organic storage duration yields insufficient information", () => {
  const result = assess(fixture({ storageDays: undefined }));
  assert.equal(result.status, "insufficient_information");
  assert.equal(result.score, null);
  assert(result.missingInformation.some((item) => item.field === "storageDays"));
});

test("reported storage and moisture reduce provisional process fit", () => {
  const result = assess(fixture({ storageDays: known(12), storageConditions: known("exposed"), moisture: known("wet") }));
  assert.equal(result.score, 92);
  assert.match(result.negativeFactors.join(" "), /Durasi penyimpanan/);
});

test("crushed PET remains a shredding candidate", () => {
  const result = assess(plastic());
  assert.equal(result.score, 100);
  assert.equal(result.status, "suitable_candidate");
  assert.match(result.positiveFactors.join(" "), /remuk/);
});

test("cracked wood fails furniture suitability despite hitting the numeric threshold", () => {
  const result = assess(wood({
    intendedUse: "wood_furniture", observations: [observation("physical_damage", true), observation("visible_decay")],
  }));
  assert.equal(result.score, 75);
  assert.equal(result.status, "not_recommended_for_intended_use");
});

test("intact wood offcuts can fit nonstructural craft", () => {
  const result = assess(wood());
  assert.equal(result.status, "suitable_candidate");
  assert.equal(result.score, 100);
});

test("stained textile retains partial reuse fit", () => {
  const result = assess(fixture({
    materialCategory: "textile", materialName: "Perca", intendedUse: "textile_craft", moisture: known("dry"),
    observations: [observation("physical_damage"), observation("visible_stains", true)],
  }));
  assert.equal(result.score, 88);
  assert.match(result.negativeFactors.join(" "), /Noda/);
});

test("optional unknown fiber composition contributes zero processing points", () => {
  const result = assess(fixture({
    materialCategory: "textile", intendedUse: "textile_recycling", observations: [observation("visible_stains")],
    moisture: known("dry"),
  }));
  assert.equal(result.score, 85);
  assert(result.missingInformation.some((item) => item.field === "materialSubtype"));
});

test("unknown polymer subtype is insufficient and a known unsupported subtype is unsuitable", () => {
  assert.equal(assess(plastic({ materialSubtype: [{ state: "unknown", provenance: seller }] })).score, null);
  const result = assess(plastic({ materialSubtype: known("PVC") }));
  assert.equal(result.status, "not_recommended_for_intended_use");
  assert.equal(result.score, 85);
});

test("missing condition stays unknown and explicit nonassessment stays not_assessed", () => {
  const result = assess(fixture({ observations: [] }));
  assert.equal(result.score, null);
  assert(result.missingInformation.some((item) => item.field === "visible_decay" && item.state === "unknown"));
  const unassessed = assess(fixture({ observations: [
    { label: "visible_decay", status: "not_assessed", reason: "insufficient_evidence", provenance: seller },
  ] }));
  assert(unassessed.missingInformation.some((item) => item.field === "visible_decay" && item.state === "not_assessed"));
});

test("conflicting seller and reviewer observations retain both provenances and withhold score", () => {
  const result = assess(fixture({
    observations: [observation("visible_decay", false), observation("visible_decay", true, reviewer)],
  }));
  assert.equal(result.status, "needs_review");
  assert.equal(result.score, null);
  assert.deepEqual(result.conflicts, ["visible_decay"]);
  assert.deepEqual(result.factors.find((factor) => factor.id === "physical_condition")?.evidence, [seller, reviewer]);
});

test("declared medical waste and hazardous residues independently block", () => {
  for (const risk of ["medical_waste", "hazardous_chemical_residue", "sharps", "prohibited_material"] as const) {
    const input = fixture();
    input.risks[risk] = known(true);
    const result = assess(input);
    assert.equal(result.status, "blocked");
    assert.equal(result.score, null);
    assert(result.safety.triggers.some((trigger) => trigger.rule === risk && trigger.status === "blocked"));
  }
});

test("potential contamination and unknown chemical container trigger review", () => {
  for (const risk of ["potential_contamination", "unknown_chemical_container"] as const) {
    const input = fixture();
    input.risks[risk] = known(true, reviewer);
    assert.equal(assess(input).status, "needs_review");
    assert.equal(assess(input).score, null);
  }
});

test("missing and contradictory safety evidence never clear guardrail", () => {
  const input = fixture();
  delete input.risks.sharps;
  assert.equal(assessMaterialSafety(input).status, "needs_review");
  assert.equal(assess(input).status, "insufficient_information");
  input.risks.sharps = [...known(false), ...known(true, reviewer)];
  const result = assess(input);
  assert.equal(result.status, "blocked");
  assert(result.safety.triggers.some((trigger) => trigger.rule === "conflict:sharps"));
  assert(result.conflicts.includes("risk.sharps"));
});

test("moderation approval and favorable factors do not override a block", () => {
  const input = fixture({ moderation: { status: "approved", recordId: "synthetic-moderation" } });
  input.risks.medical_waste = known(true);
  const result = assess(input);
  assert(result.factors.every((factor) => factor.score === 1));
  assert.equal(result.score, null);
  assert.equal(result.status, "blocked");
  const upcycling = prepareUpcyclingInput(input, { value: 2, unit: "kg" });
  assert.equal(upcycling.recommendationMode, "blocked");
  assert.deepEqual(upcycling.processingConstraints, []);
});

test("moderator rejection stays blocked after seller confirmation", () => {
  const result = assess(fixture({ moderation: { status: "rejected", recordId: "synthetic-moderation" } }));
  assert.equal(result.status, "blocked");
  assert.equal(result.safety.triggers[0].moderationRecordId, "synthetic-moderation");
});

test("wood treatment and previous plastic use apply material-specific guardrails", () => {
  assert.equal(assess(wood({ chemicalTreatment: known(true) })).status, "needs_review");
  assert.equal(assess(plastic({ previousPlasticUse: known("chemical") })).status, "needs_review");
  assert.equal(assess(plastic({ previousPlasticUse: known("medical") })).status, "blocked");
});

test("malformed inputs and evidence fail validation", () => {
  assert.throws(() => assess(fixture({ materialName: " " })), TypeError);
  assert.throws(() => assess(fixture({ storageDays: known(-1) })), TypeError);
  assert.throws(() => assess(fixture({ storageDays: known(NaN) })), TypeError);
  assert.throws(() => assess(fixture({ risks: { sharps: null } } as unknown as MaterialSuitabilityInput)), TypeError);
  const invalidObservation = observation("visible_decay");
  Object.assign(invalidObservation, { provenance: { ...seller, reportedAt: "yesterday" } });
  assert.throws(() => assess(fixture({ observations: [invalidObservation] })), TypeError);
  assert.throws(() => prepareUpcyclingInput(fixture(), { value: Infinity, unit: "kg" }), TypeError);
});

test("scoring is deterministic, versioned and bounded 0 to 100", () => {
  assert.deepEqual(assess(fixture()), assess(fixture()));
  assert.equal(assess(fixture()).rulesetVersion, suitabilityRules.version);
  assert.equal(assess(fixture()).score, 100);
  assert.equal(assess(fixture({ materialCategory: "textile" })).score, 0);
});

test("missing material identity or origin never yields a score", () => {
  const result = assess(fixture({ materialName: null, materialCategory: "unknown", origin: undefined }));
  assert.equal(result.score, null);
  assert.equal(result.status, "insufficient_information");
  assert(result.missingInformation.some((issue) => issue.field === "materialName"));
});

test("material classifier confidence has no effect on score or audit evidence", () => {
  const input = fixture();
  const lower = { ...input, confidence: 0.01 };
  const upper = { ...input, confidence: 0.99 };
  assert.deepEqual(assess(lower), assess(upper));
});

test("unsupported and restricted uses produce no numeric score", () => {
  assert.equal(assess(fixture({ intendedUse: "other" })).status, "not_recommended_for_intended_use");
  assert.equal(assess(fixture({ intendedUse: "toString" })).score, null);
  for (const use of ["food", "animal_feed", "structural"]) {
    const result = assess(fixture({ intendedUse: use }));
    assert.equal(result.score, null);
    assert.equal(result.safety.status, "needs_review");
  }
});

test("works when the condition classifier is unavailable and ignores its observations", () => {
  assert.equal(assess(fixture({ modelAvailability: "unavailable" })).score, 100);
  const model = { source: "model", modelVersion: "synthetic", photoId: "photo",
    provider: "wasm", assessedAt: "2026-12-04T09:00:00+07:00" } as const;
  const observed = { label: "visible_decay", status: "not_observed", provenance: model } as const;
  assert.equal(assess(fixture({ observations: [observed] })).score, null);
  const simulatedSafety = fixture();
  Object.assign(simulatedSafety.risks, { medical_waste: [{ state: "known", value: false, provenance: model }] });
  assert.throws(() => assess(simulatedSafety), TypeError);
});

test("phase 9 receives constraints and restricts incomplete or incompatible inputs", () => {
  const quantity = { value: 2, unit: "kg" };
  assert.equal(prepareUpcyclingInput(fixture(), quantity).recommendationMode, "ordinary");
  assert.equal(prepareUpcyclingInput(fixture({ observations: [] }), quantity).recommendationMode, "review_only");
  const result = prepareUpcyclingInput(plastic({ materialSubtype: known("PVC") }), quantity);
  assert.equal(result.recommendationMode, "review_only");
  assert(result.processingConstraints.length > 0);
});
