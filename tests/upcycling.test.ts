import assert from "node:assert/strict";
import { test } from "node:test";
import { convexToJson } from "convex/values";
import { conditionLabels, type ConditionObservation } from "../src/lib/ai/material-condition";
import { riskIndicators, type Evidence } from "../src/lib/ai/material-safety";
import { consultUpcycling, estimateEconomics, knowledgeBase, knowledgeBaseVersion, recommendUpcycling,
  type EstimateInput, type UpcyclingInput } from "../src/lib/ai/upcycling";
import { upcyclingRules } from "../src/lib/ai/upcycling/knowledge-base";
import { parseUpcyclingAnalyzePayload } from "../src/lib/ai/upcycling-analyze";
import {
  buildUpcyclingImagePrompt,
  DEFAULT_UPCYCLING_IMAGE_API_URL,
  resolveUpcyclingImageApiUrl,
} from "../src/lib/ai/upcycling-image";
import { isSameOriginAllowed } from "../src/lib/server/ai-route-guard";
import { safeJsonLd } from "../src/lib/server/public-listing-seo";
import { getClientIp } from "../src/lib/server/session-cookie";
import { dataUrlToBlob } from "../src/lib/api/real/client";
import { sanitizeNextPath } from "../src/lib/utils/auth-redirect";

const seller = { source: "seller", reportId: "synthetic", reportedAt: "2026-12-04T09:00:00+07:00" } as const;
const reviewer = { source: "human_review", reviewId: "synthetic", reviewerId: "synthetic",
  reviewedAt: "2026-12-04T09:00:00+07:00" } as const;
const known = <T>(value: T): Evidence<T>[] => [{ state: "known", value, provenance: seller }];
const observation = (label: ConditionObservation["label"], observed = false): ConditionObservation =>
  ({ label, status: observed ? "observed" : "not_observed", provenance: seller });
const range = (min: number, max = min): EstimateInput => ({ min, max, source: "user", basis: "Synthetic batch fixture" });
const batchCosts = { additionalMaterialsIdr: range(2_000), processingIdr: range(3_000, 4_000),
  packagingIdr: range(0), laborIdr: range(5_000) };

function fixture(category: UpcyclingInput["material"]["materialCategory"] = "textile"): UpcyclingInput {
  const material: UpcyclingInput["material"] = {
    materialCategory: category, materialName: "Lot sintetis", materialProvenance: seller,
    modelAvailability: "unavailable", observations: conditionLabels.map((label) => observation(label)),
    risks: Object.fromEntries(riskIndicators.map((risk) => [risk, known(false)])),
    origin: known("Sisa produksi sintetis"), storageConditions: known("protected"), storageDays: known(2),
    moisture: category === "organic" ? known("damp") : known("dry"),
    ...(category === "plastic" && { materialSubtype: known("PET"), previousPlasticUse: known("ordinary") }),
    ...(category === "organic" && { materialSubtype: known("produce_scraps") }),
    ...(category === "wood" && { chemicalTreatment: known(false) }),
  };
  const recipes = knowledgeBase.filter((entry) => entry.category === category);
  return {
    material, quantity: { value: 3, unit: category === "wood" ? "pcs" : "kg" },
    buyer: { skill: "intermediate", tools: [...new Set(recipes.flatMap((entry) => entry.tools))] },
    recipeEvidence: Object.fromEntries(recipes.map(({ id }) => [id, known(true)])),
    maxResults: 25,
  };
}

function get(input: UpcyclingInput, id: string) {
  const recommendation = recommendUpcycling(input).recommendations.find((item) => item.id === id);
  assert(recommendation, id);
  return recommendation;
}

test("textile craft works without formal subtype, but fiber feedstock requires composition", () => {
  const input = fixture();
  assert.equal(get(input, "fabric-ties").eligibility, "eligible");
  assert.equal(get(input, "textile-feedstock").eligibility, "conditional");
  input.material.materialSubtype = known("cotton");
  assert.equal(get(input, "textile-feedstock").eligibility, "eligible");
});

test("wood offcuts support nonstructural craft", () => {
  const option = get(fixture("wood"), "wood-mosaic");
  assert.equal(option.eligibility, "eligible");
  assert.equal(option.intendedUse, "wood_non_structural_craft");
  assert(option.processingOverview.length);
});

test("known PET only matches compatible plastic pathways", () => {
  const input = fixture("plastic");
  const result = recommendUpcycling(input);
  assert.equal(get(input, "recycle-pet").eligibility, "eligible");
  assert(result.excluded.some(({ id }) => id === "recycle-pp"));
  assert.equal(get(input, "pet-planter").eligibility, "conditional");
  input.quantity = { value: 3, unit: "pcs" };
  assert.equal(get(input, "pet-planter").eligibility, "eligible");
});

test("produce scraps match composting and vermicomposting, not a coffee-only recipe", () => {
  const input = fixture("organic");
  assert.equal(get(input, "produce-compost").suitabilityScore, 100);
  assert.equal(get(input, "vermicompost").eligibility, "eligible");
  assert(recommendUpcycling(input).excluded.some(({ id }) => id === "coffee-compost"));
});

test("unknown material category requests confirmation", () => {
  const result = recommendUpcycling(fixture("unknown"));
  assert.equal(result.recommendationMode, "review_only");
  assert.deepEqual(result.recommendations, []);
  assert(result.requiredInformation.some(({ field }) => field === "materialCategory"));
});

test("unknown polymer does not become PET based on a material name or model prediction", () => {
  const input = fixture("plastic");
  delete input.material.materialSubtype;
  input.material.materialName = "Botol PET";
  Object.assign(input.material, { predictedCategory: "plastic", confidence: .999 });
  const option = get(input, "recycle-pet");
  assert.equal(option.eligibility, "conditional");
  assert.deepEqual(option.processingOverview, []);
  assert(option.requiredInformation.some(({ field }) => field === "materialSubtype"));
});

test("shortage excludes the recipe and unconverted units request clarification", () => {
  const input = fixture();
  input.quantity = { value: .01, unit: "kg" };
  assert(recommendUpcycling(input).excluded.some(({ id }) => id === "fabric-ties"));
  input.quantity = { value: 50, unit: "g" };
  const option = get(input, "fabric-ties");
  assert.equal(option.eligibility, "conditional");
  assert(option.requiredInformation.some(({ field }) => field === "quantity"));
});

test("unknown condition hides instructions and preserves the Phase 8 null score", () => {
  const input = fixture();
  input.material.observations = [{ label: "physical_damage", status: "unknown", provenance: seller }];
  const option = get(input, "fabric-ties");
  assert.equal(option.suitabilityScore, null);
  assert.equal(option.eligibility, "conditional");
  assert.deepEqual(option.processingOverview, []);
});

test("contradictory reviewer and seller observations require review", () => {
  const input = fixture();
  input.material.observations = [...input.material.observations,
    { label: "visible_stains", status: "observed", provenance: reviewer }];
  const result = recommendUpcycling(input);
  assert.equal(result.recommendationMode, "review_only");
  assert(result.manualReviewRequired);
  assert.equal(result.recommendations.length, 0);
  assert(result.requiredInformation.some(({ field }) => field === "visible_stains"));
});

test("declared medical or hazardous chemical waste is blocked", () => {
  for (const risk of ["medical_waste", "hazardous_chemical_residue"] as const) {
    const input = fixture();
    input.material.risks[risk] = known(true);
    const result = recommendUpcycling(input);
    assert.equal(result.recommendationMode, "blocked");
    assert.equal(result.safetyStatus, "blocked");
    assert.deepEqual(result.recommendations, []);
    assert(result.safetyConcerns.some(({ field }) => field === risk));
    assert.equal(consultUpcycling(input, { kind: "products" }).status, "unavailable");
  }
});

test("contamination, chemical treatment and previous chemical use suppress instructions", () => {
  const textile = fixture();
  textile.material.risks.potential_contamination = known(true);
  const wood = fixture("wood");
  wood.material.chemicalTreatment = known(true);
  const plastic = fixture("plastic");
  plastic.material.previousPlasticUse = known("chemical");
  for (const input of [textile, wood, plastic]) {
    const result = recommendUpcycling(input);
    assert.equal(result.recommendationMode, "review_only");
    assert.equal(result.safetyStatus, "needs_review");
    assert(result.manualReviewRequired);
    assert.deepEqual(result.recommendations, []);
  }
});

test("missing risk evidence requires review and restricted use cannot silently switch goals", () => {
  const input = fixture("organic");
  delete input.material.risks.sharps;
  let result = recommendUpcycling(input);
  assert.equal(result.recommendationMode, "review_only");
  assert(result.requiredInformation.some(({ field }) => field === "risk.sharps"));
  input.material.risks.sharps = known(false);
  input.buyer!.intendedUse = "food";
  result = recommendUpcycling(input);
  assert(result.safetyConcerns.some(({ field }) => field === "intended_use_requires_specialist"));
  assert.equal(result.recommendations.length, 0);
});

test("each intended use is assessed separately for cracked wood and crushed PET", () => {
  const wood = fixture("wood");
  wood.material.observations = wood.material.observations.map((item) =>
    item.label === "physical_damage" ? observation("physical_damage", true) : item);
  const result = recommendUpcycling(wood);
  assert(result.excluded.some(({ id }) => id === "wood-trim"));
  assert.equal(get(wood, "wood-mosaic").eligibility, "eligible");
  assert.equal(result.useAssessments.find(({ intendedUse }) => intendedUse === "wood_furniture")?.score, 75);
  assert.equal(result.useAssessments.find(({ intendedUse }) => intendedUse === "wood_non_structural_craft")?.score, 84);

  const plastic = fixture("plastic");
  plastic.material.observations = plastic.material.observations.map((item) =>
    item.label === "physical_damage" ? observation("physical_damage", true) : item);
  assert.equal(get(plastic, "recycle-pet").eligibility, "eligible");
  assert(recommendUpcycling(plastic).excluded.some(({ id }) => id === "pet-planter"));
});

test("missing stock evidence is conditional and a known mismatch excludes", () => {
  const input = fixture();
  input.recipeEvidence = {};
  assert.equal(get(input, "fabric-ties").eligibility, "conditional");
  input.recipeEvidence = { "fabric-ties": known(false) };
  assert(recommendUpcycling(input).excluded.some(({ id }) => id === "fabric-ties"));
});

test("tool, skill, processing and time constraints are checked independently", () => {
  const input = fixture();
  input.buyer = { skill: "beginner", tools: ["gunting kain"] };
  assert.equal(get(input, "fabric-ties").eligibility, "eligible");
  assert(recommendUpcycling(input).excluded.find(({ id }) => id === "patchwork-tote")?.reasons.length === 2);
  delete input.buyer.tools;
  assert.equal(get(input, "fabric-ties").eligibility, "conditional");
  input.buyer = { ...input.buyer, excludedProcesses: ["cutting"] };
  assert(recommendUpcycling(input).excluded.find(({ id }) => id === "fabric-ties")?.reasons.some((reason) =>
    reason.includes("cutting")));
  input.buyer = { skill: "intermediate", tools: ["gunting kain"], availableMinutes: 0 };
  assert(recommendUpcycling(input).excluded.some(({ id }) => id === "fabric-ties"));
});

test("ranking is deterministic with a stable ID tie-break, factors and a result cap", () => {
  const input = fixture("wood");
  const result = recommendUpcycling(input);
  assert.deepEqual(result, recommendUpcycling(input));
  assert.equal(result.recommendations[0].id, "wood-mosaic");
  assert.equal(result.recommendations[0].rank, 1);
  assert.equal(result.recommendations[0].rankingFactors.length, 5);
  const tied = result.recommendations.filter(({ rankScore }) => rankScore === 83).map(({ id }) => id);
  assert(tied.length > 1);
  assert.deepEqual(tied, [...tied].sort());
  assert.equal(recommendUpcycling({ ...input, maxResults: 2 }).recommendations.length, 2);
});

test("economic bounds, margin and provenance use explicit assumptions", () => {
  const result = estimateEconomics({
    ...batchCosts, materialPriceIdr: range(10_000), saleableYield: range(3, 4),
    sellingPriceIdrPerUnit: { ...range(10_000, 12_000), source: "sourced", reference: "Synthetic source ID" },
  }, "pcs");
  assert.equal(result.status, "complete");
  assert.deepEqual(result.cost, { min: 20_000, max: 21_000 });
  assert.deepEqual(result.revenue, { min: 30_000, max: 48_000 });
  assert.deepEqual(result.grossSurplus, { min: 9_000, max: 28_000 });
  assert(Math.abs((result.marginPercent?.min ?? 0) - 30) < 1e-8);
  assert.equal(result.assumptions.find(({ field }) => field === "sellingPriceIdrPerUnit")?.source, "sourced");
});

test("unknown prices and zero revenue have no fabricated margin", () => {
  const result = estimateEconomics({ saleableYield: range(2) }, "pcs");
  assert.equal(result.status, "incomplete");
  assert.equal(result.cost, null);
  assert.equal(result.revenue, null);
  assert.equal(result.grossSurplus, null);
  assert(result.missing.includes("sellingPriceIdrPerUnit"));
  const zero = estimateEconomics({ ...batchCosts, materialPriceIdr: range(0), saleableYield: range(0, 1),
    sellingPriceIdrPerUnit: range(0, 3) }, "pcs");
  assert.equal(zero.marginPercent, null);
  assert((zero.grossSurplus?.min ?? 0) < 0);
});

test("budget compares a complete cost range independently of revenue", () => {
  const input = fixture();
  input.buyer = { ...input.buyer, budgetIdr: 21_000 };
  assert.equal(get(input, "fabric-ties").eligibility, "conditional");
  input.materialPriceIdr = range(10_000);
  input.economics = { "fabric-ties": batchCosts };
  const option = get(input, "fabric-ties");
  assert.equal(option.eligibility, "eligible");
  assert.equal(option.economics.status, "incomplete");
  const consult = consultUpcycling(input, { kind: "budget" });
  assert(consult.status === "answered" && consult.focusedRecommendation?.id === "fabric-ties");
  input.buyer.budgetIdr = 19_000;
  assert(recommendUpcycling(input).excluded.some(({ id }) => id === "fabric-ties"));
});

test("malformed quantity and economic assumptions throw a TypeError", () => {
  for (const value of [0, NaN, Infinity, -1]) {
    assert.throws(() => recommendUpcycling({ ...fixture(), quantity: { value, unit: "kg" } }), TypeError);
  }
  assert.throws(() => recommendUpcycling({ ...fixture(), quantity: { value: 1.5, unit: "pcs" } }), TypeError);
  assert.throws(() => estimateEconomics({ materialPriceIdr: range(5, 1) }, "kg"), TypeError);
  assert.throws(() => estimateEconomics({ saleableYield: range(.5) }, "pcs"), TypeError);
  assert.throws(() => estimateEconomics({ saleableYield: range(2), sellingPriceIdrPerUnit: range(Number.MAX_VALUE) }, "pcs"), TypeError);
});

test("structured consultation supports all named topics and rejects unrestricted text", () => {
  const input = fixture();
  const easiest = consultUpcycling(input, { kind: "easiest" });
  assert(easiest.status === "answered" && easiest.focusedRecommendation?.difficulty === "beginner");
  const tools = consultUpcycling(input, { kind: "fewest_tools" });
  assert(tools.status === "answered" && tools.focusedRecommendation?.tools.length === 1);
  const extras = consultUpcycling(input, { kind: "additional_materials", recipeId: "fabric-coaster" });
  assert(extras.status === "answered" && extras.focusedRecommendation?.additionalMaterials.includes("Benang"));
  const usage = consultUpcycling(input, { kind: "suitability", intendedUse: "textile_craft" });
  assert(usage.status === "answered" && usage.assessment.useAssessments[0].intendedUse === "textile_craft");
  assert.equal(consultUpcycling(input, { kind: "products" }).status, "answered");
  assert.equal(consultUpcycling(input, { kind: "missing_information" }).status, "answered");
  assert.equal(consultUpcycling(input, { kind: "budget" }).status, "unavailable");
  assert.equal(consultUpcycling(input, { kind: "unsupported", query: "Forecast exchange rates" }).status, "unsupported");
});

test("positive hazards and trusted rejection prevail over favorable reports and approval", () => {
  const input = fixture("plastic");
  input.material.moderation = { status: "approved", recordId: "synthetic" };
  input.material.risks.sharps = [...known(false), ...known(true)];
  assert.equal(recommendUpcycling(input).recommendationMode, "blocked");
  input.material.risks.sharps = known(false);
  input.material.previousPlasticUse = [...known("ordinary" as const), ...known("medical" as const)];
  assert.equal(recommendUpcycling(input).recommendationMode, "blocked");
  input.material.previousPlasticUse = known("ordinary");
  input.material.moderation.status = "rejected";
  assert.equal(recommendUpcycling(input).recommendationMode, "blocked");
});

test("knowledge base has unique IDs, matching profiles and honest provenance", () => {
  assert.equal(knowledgeBase.length, 25);
  assert.equal(new Set(knowledgeBase.map(({ id }) => id)).size, 25);
  assert.equal(new Set(knowledgeBase.map(({ category }) => category)).size, 4);
  for (const recipe of knowledgeBase) {
    assert.match(recipe.id, /^[a-z]+(?:-[a-z]+)*$/);
    assert.equal(recipe.version, knowledgeBaseVersion);
    assert.equal(recipe.verification, "provisional");
    assert.equal(upcyclingRules.profiles[recipe.intendedUse].category, recipe.category);
    assert(recipe.minimum.value > 0 && recipe.steps.length && recipe.safety.length && recipe.stockRequirement);
    assert(recipe.processes.length);
    assert(recipe.provenance.basis && recipe.provenance.references.every((reference) => reference.startsWith("https://")));
    assert(recipe.disqualifyingConditions.every((condition) => conditionLabels.includes(condition)));
  }
});

test("condition model can be unavailable and model output is ignored as evidence", () => {
  const input = fixture();
  assert.equal(get(input, "fabric-ties").eligibility, "eligible");
  input.material.observations = [{
    label: "suspected_mold", status: "not_observed",
    provenance: { source: "model", modelVersion: "synthetic", photoId: "photo", provider: "wasm",
      assessedAt: "2026-12-04T09:00:00+07:00" },
  }];
  const option = get(input, "fabric-ties");
  assert.equal(option.eligibility, "conditional");
  assert(option.requiredInformation.some(({ field }) => field === "suspected_mold"));
});

test("shared public import emits JSON compatible with Convex values", () => {
  const result = recommendUpcycling(fixture());
  assert.deepEqual(convexToJson(JSON.parse(JSON.stringify(result))), result);
  assert.doesNotMatch(JSON.stringify(result), /reportId|reviewerId|reviewId|photoId/);
});

test("buildUpcyclingImagePrompt composes sanitized studio prompts within length cap", () => {
  const explicit = buildUpcyclingImagePrompt({
    title: "Nampan Kayu",
    imagePrompt: "Handcrafted teak wood tray \u0007\u2014 natural grain",
    category: "wood",
  });
  assert(explicit.includes("Handcrafted teak wood tray - natural grain"));
  assert(explicit.includes("no watermark"));
  assert(!explicit.includes("\u2014"));
  assert(explicit.length <= 420);

  const fallback = buildUpcyclingImagePrompt({
    title: "Tas Perca Denim",
    materialName: "Perca jeans konveksi",
    description: "Tas belanja harian dari sambungan kain perca.",
    category: "textile",
  });
  assert(fallback.includes("Tas Perca Denim"));
  assert(fallback.includes("upcycled fabric scraps"));
  assert(fallback.length <= 420);

  const longPrompt = buildUpcyclingImagePrompt({
    title: "A".repeat(300),
    description: "B".repeat(300),
    materialName: "C".repeat(300),
    category: "plastic",
  });
  assert(longPrompt.length <= 420);
  assert.equal(resolveUpcyclingImageApiUrl(), DEFAULT_UPCYCLING_IMAGE_API_URL);
});

test("parseUpcyclingAnalyzePayload preserves optional imagePrompt cleanly", () => {
  const withPrompt = parseUpcyclingAnalyzePayload(
    JSON.stringify({
      safetyStatus: "safe",
      safetyWarning: null,
      detectedCategory: "wood",
      analysisSummary: "Potongan kayu kering cocok untuk kerajinan.",
      materialType: "Kayu jati Belanda",
      characteristics: "Kering",
      potential: "Dekorasi rumah",
      recommendationsSubtitle: "Tiga ide produk praktis.",
      ideas: [
        {
          title: "Nampan Kayu",
          difficulty: "Mudah",
          description: "Nampan saji estetik dari bilah kayu.",
          imagePrompt: "Minimalist reclaimed teak serving tray on linen mat",
          guideSubtitle: "Langkah membuat nampan.",
          steps: [{ title: "Amplas", detail: "Haluskan permukaan kayu." }],
          tools: ["Amplas", "Lem kayu"],
          estimatedTime: "60 menit",
          timeNote: "Tunggu lem kering sempurna.",
        },
      ],
    }),
    "wood",
  );
  assert(withPrompt && withPrompt.safetyStatus === "safe");
  assert.equal(
    withPrompt.ideas[0]?.imagePrompt,
    "Minimalist reclaimed teak serving tray on linen mat",
  );

  const withoutPrompt = parseUpcyclingAnalyzePayload(
    JSON.stringify({
      safetyStatus: "safe",
      safetyWarning: null,
      detectedCategory: "textile",
      analysisSummary: "Kain perca bersih siap jahit.",
      materialType: "Kain perca katun",
      characteristics: "Bersih dan kering",
      potential: "Aksesori jahit",
      recommendationsSubtitle: "Ide produk tekstil.",
      ideas: [
        {
          title: "Tatakan Gelas Perca",
          difficulty: "Mudah",
          description: "Tatakan gelas warna-warni dari perca katun.",
          guideSubtitle: "Langkah jahit tatakan.",
          steps: [{ title: "Potong", detail: "Potong persegi 12 cm." }],
          tools: ["Gunting", "Benang"],
          estimatedTime: "30 menit",
          timeNote: "Cocok untuk pemula.",
        },
      ],
    }),
    "textile",
  );
  assert(withoutPrompt && withoutPrompt.safetyStatus === "safe");
  assert.equal(withoutPrompt.ideas[0]?.imagePrompt, undefined);
});

test("security hardening: getClientIp resists spoofed X-Forwarded-For", () => {
  const spoofedReq = new Request("https://www.saber.web.id/api/convex", {
    headers: {
      "x-forwarded-for": "1.2.3.4, 203.0.113.55",
    },
  });
  assert.equal(getClientIp(spoofedReq), "203.0.113.55");

  const vercelReq = new Request("https://www.saber.web.id/api/convex", {
    headers: {
      "x-vercel-forwarded-for": "198.51.100.10, 10.0.0.1",
      "x-forwarded-for": "1.2.3.4, 5.6.7.8",
    },
  });
  assert.equal(getClientIp(vercelReq), "198.51.100.10");

  const cfReq = new Request("https://www.saber.web.id/api/convex", {
    headers: {
      "cf-connecting-ip": "198.51.100.22",
      "x-forwarded-for": "1.2.3.4",
    },
  });
  assert.equal(getClientIp(cfReq), "198.51.100.22");

  const realIpReq = new Request("https://www.saber.web.id/api/convex", {
    headers: {
      "x-real-ip": "203.0.113.77",
      "x-forwarded-for": "1.2.3.4",
    },
  });
  assert.equal(getClientIp(realIpReq), "203.0.113.77");
});

test("security hardening: resolveUpcyclingImageApiUrl rejects SSRF and private hosts", () => {
  const blockedUrls = [
    "http://image-api.example.com",
    "https://localhost/image",
    "https://127.0.0.1/image",
    "https://169.254.169.254/latest/meta-data",
    "https://10.0.0.5/internal",
    "https://172.16.0.1/internal",
    "https://192.168.1.10/internal",
    "https://[::1]/internal",
    "https://user:pass@image-api.example.com",
  ];
  for (const url of blockedUrls) {
    assert.equal(resolveUpcyclingImageApiUrl(url), DEFAULT_UPCYCLING_IMAGE_API_URL, `should reject ${url}`);
  }
  assert.equal(
    resolveUpcyclingImageApiUrl("https://custom-worker.workers.dev/"),
    "https://custom-worker.workers.dev",
  );
});

test("security hardening: isSameOriginAllowed validates origin and fallback referer", () => {
  const crossOrigin = new Request("https://www.saber.web.id/api/ai/upcycling-image", {
    headers: { host: "www.saber.web.id", origin: "https://evil.example" },
  });
  assert.equal(isSameOriginAllowed(crossOrigin), false);

  const crossReferer = new Request("https://www.saber.web.id/api/ai/upcycling-image", {
    headers: { host: "www.saber.web.id", referer: "https://evil.example/phish" },
  });
  assert.equal(isSameOriginAllowed(crossReferer), false);

  const sameReferer = new Request("https://www.saber.web.id/api/ai/upcycling-image", {
    headers: { host: "www.saber.web.id", referer: "https://www.saber.web.id/upcycling" },
  });
  assert.equal(isSameOriginAllowed(sameReferer), true);
});

test("security hardening: sanitizeNextPath supports /upcycling and blocks open redirects", () => {
  assert.equal(sanitizeNextPath("/upcycling"), "/upcycling");
  assert.equal(sanitizeNextPath("/upcycling?tab=ide"), "/upcycling?tab=ide");
  assert.equal(sanitizeNextPath("/dampak"), "/dampak");
  assert.equal(sanitizeNextPath("/buyer/marketplace"), "/buyer/marketplace");
  assert.equal(sanitizeNextPath("//evil.example"), null);
  assert.equal(sanitizeNextPath("/\\evil.example"), null);
  assert.equal(sanitizeNextPath("/admin/dashboard"), null);
  assert.equal(sanitizeNextPath("/buyer/onboarding"), null);
});

test("security hardening: safeJsonLd escapes HTML and line-separator characters", () => {
  const out = safeJsonLd({ name: "</script>&<img src=x>\u2028\u2029" });
  assert(!out.includes("<"));
  assert(!out.includes(">"));
  assert(!out.includes("&"));
  assert(!out.includes("\u2028"));
  assert(!out.includes("\u2029"));
  assert(out.includes("\\u003c/script\\u003e\\u0026"));
});

test("upload fix: dataUrlToBlob decodes raster data URLs locally without fetch(data:)", async () => {
  const pngHeaderBase64 = "iVBORw0KGgo=";
  const blob = dataUrlToBlob(`data:image/png;base64,${pngHeaderBase64}`);
  assert.equal(blob.type, "image/png");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.deepEqual(Array.from(bytes), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const jpgBlob = dataUrlToBlob("data:image/jpg;base64,/9j/4A==");
  assert.equal(jpgBlob.type, "image/jpeg");

  assert.throws(() => dataUrlToBlob("data:image/svg+xml;base64,PHN2Zz4="));
  assert.throws(() => dataUrlToBlob("https://example.com/a.png"));
});
