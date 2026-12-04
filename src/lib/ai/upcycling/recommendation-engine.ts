import { invalid, resolveEvidence, textValue, validateEvidence } from "../material-safety";
import { prepareUpcyclingInput, type UpcyclingAssessmentInput } from "../material-suitability";
import { estimateEconomics, type EconomicEstimate } from "./economic-estimator";
import { knowledgeBase, knowledgeBaseVersion, upcyclingRules } from "./knowledge-base";
import { processes, skills, type Recipe, type UpcyclingInput } from "./types";

export const recommendationRulesVersion = "sisa-upcycling-v1";
const limitations = ["Kecocokan bersifat sementara. Hasil ini tidak menetapkan keamanan bahan atau persetujuan listing."];

type Issue = { field: string; message: string };
type Eligibility = "eligible" | "conditional" | "excluded";
type RankFactor = { factor: string; points: number; maximum: number; reason: string };
type UseAssessment = {
  intendedUse: string;
  status: UpcyclingAssessmentInput["suitability"]["status"];
  score: number | null;
  reasons: string[];
};

export type Recommendation = {
  id: string;
  productName: string;
  description: string;
  materialCompatibility: Pick<Recipe, "category" | "subtypes" | "minimum" | "stockRequirement">;
  intendedUse: string;
  suitabilityScore: number | null;
  eligibility: Exclude<Eligibility, "excluded">;
  rank: number | null;
  rankScore: number | null;
  rankingFactors: readonly RankFactor[];
  difficulty: Recipe["difficulty"];
  tools: Recipe["tools"];
  processes: Recipe["processes"];
  additionalMaterials: Recipe["additionalMaterials"];
  activeMinutes: Recipe["activeMinutes"];
  processingOverview: readonly string[];
  processingConstraints: readonly string[];
  economics: EconomicEstimate;
  requiredInformation: Issue[];
  safetyLimitations: readonly string[];
  reasons: string[];
  provenance: Recipe["provenance"];
  verification: Recipe["verification"];
  recommendationMode: UpcyclingAssessmentInput["recommendationMode"];
  knowledgeBaseVersion: string;
  rulesetVersion: string;
};

export type RecommendationResult = {
  recommendationMode: UpcyclingAssessmentInput["recommendationMode"];
  safetyStatus: UpcyclingAssessmentInput["safetyStatus"];
  safetyConcerns: Issue[];
  manualReviewRequired: boolean;
  requiredInformation: Issue[];
  limitations: readonly string[];
  nextAction: string | null;
  knowledgeBaseVersion: string;
  rulesetVersion: string;
  suitabilityRulesetVersion: string;
  safetyPolicyVersion: string;
  useAssessments: UseAssessment[];
  recommendations: Recommendation[];
  excluded: { id: string; intendedUse: string; reasons: string[] }[];
};

const normalize = (value: string) => value.trim().toLowerCase();
const compareId = (a: { id: string }, b: { id: string }) => a.id < b.id ? -1 : Number(a.id > b.id);

function validateOptions(input: UpcyclingInput) {
  const { buyer, maxResults } = input;
  if ((maxResults !== undefined && (!Number.isSafeInteger(maxResults) || maxResults <= 0)) ||
      (buyer !== undefined && (!buyer || typeof buyer !== "object" || Array.isArray(buyer)))) invalid("preferensi pembeli");
  if (buyer) {
    if ((buyer.tools !== undefined && (!Array.isArray(buyer.tools) || !buyer.tools.every(textValue))) ||
        (buyer.excludedProcesses !== undefined && (!Array.isArray(buyer.excludedProcesses) ||
          !buyer.excludedProcesses.every((process) => processes.includes(process)))) ||
        (buyer.skill !== undefined && !skills.includes(buyer.skill)) ||
        [buyer.budgetIdr, buyer.availableMinutes].some((value) => value !== undefined && (!Number.isFinite(value) || value < 0)) ||
        [buyer.intendedUse, buyer.goalRecipeId].some((value) => value !== undefined && !textValue(value))) {
      invalid("preferensi pembeli");
    }
  }
  for (const record of [input.recipeEvidence, input.economics]) {
    if (record !== undefined && (!record || typeof record !== "object" || Array.isArray(record) ||
      Object.keys(record).some((id) => !knowledgeBase.some((recipe) => recipe.id === id)))) invalid("data resep");
  }
  for (const evidence of Object.values(input.recipeEvidence ?? {})) {
    validateEvidence(evidence, (value) => typeof value === "boolean", "persyaratan stok resep");
  }
}

function issuesFor(assessment: UpcyclingAssessmentInput) {
  return [
    ...assessment.missingInformation.map(({ field, message }) => ({ field, message })),
    ...assessment.suitability.conflicts.map((field) => ({ field, message: `Klarifikasi bukti yang bertentangan untuk ${field}.` })),
  ];
}

function uniqueIssues(issues: Issue[]) {
  return [...new Map(issues.map((issue) => [issue.field, issue])).values()];
}

export function recommendUpcycling(input: UpcyclingInput): RecommendationResult {
  if (!input?.material) invalid("material");
  validateOptions(input);
  const buyer = input.buyer;
  const selectedUse = buyer?.intendedUse?.trim();
  const base = prepareUpcyclingInput({ ...input.material, intendedUse: selectedUse ?? "upcycling" },
    input.quantity, upcyclingRules);
  if (normalize(input.quantity.unit) === "pcs" && !Number.isSafeInteger(input.quantity.value)) invalid("jumlah satuan pcs");
  const result: RecommendationResult = {
    recommendationMode: "review_only", safetyStatus: base.safetyStatus,
    safetyConcerns: base.suitability.safety.triggers.map(({ rule, message }) => ({ field: rule, message })),
    manualReviewRequired: base.suitability.manualReviewRequired,
    requiredInformation: issuesFor(base),
    limitations, nextAction: "Lengkapi informasi yang diminta atau pilih penggunaan yang sesuai.",
    recommendations: [], excluded: [], useAssessments: [],
    knowledgeBaseVersion, rulesetVersion: recommendationRulesVersion,
    suitabilityRulesetVersion: base.suitability.rulesetVersion, safetyPolicyVersion: base.suitability.safetyPolicyVersion,
  };
  if (base.recommendationMode === "blocked") return {
    ...result, recommendationMode: "blocked", nextAction: "Hentikan rencana pemrosesan dan hubungi moderator atau pengelola limbah yang berwenang.",
  };
  const subtype = resolveEvidence(input.material.materialSubtype?.map((item) => item.state === "known" ?
    { ...item, value: normalize(item.value) } : item));
  if (subtype.state === "conflicting") {
    result.manualReviewRequired = true;
    result.requiredInformation = uniqueIssues([...result.requiredInformation,
      { field: "materialSubtype", message: "Klarifikasi jenis material yang dilaporkan berbeda." }]);
  }
  if (base.safetyStatus !== "no_known_policy_trigger" || base.suitability.conflicts.length ||
      subtype.state === "conflicting") return result;
  if (base.materialCategory === "unknown") return result;

  const recipes = knowledgeBase.filter((recipe) => recipe.category === base.materialCategory &&
    (!selectedUse || recipe.intendedUse === selectedUse) &&
    (!buyer?.goalRecipeId || recipe.id === buyer.goalRecipeId.trim()));
  if (!recipes.length) {
    result.excluded = knowledgeBase.filter(({ id }) => id === buyer?.goalRecipeId?.trim()).map((recipe) => ({
      id: recipe.id, intendedUse: recipe.intendedUse, reasons: ["Resep tidak sesuai dengan kategori atau tujuan yang dipilih."],
    }));
    result.nextAction = "Pilih tujuan atau produk yang didukung untuk kategori material ini.";
    return result;
  }

  const byUse = new Map<string, UpcyclingAssessmentInput>();
  for (const { intendedUse } of recipes) {
    if (!byUse.has(intendedUse)) byUse.set(intendedUse, selectedUse === intendedUse ? base :
      prepareUpcyclingInput({ ...input.material, intendedUse }, input.quantity, upcyclingRules));
  }
  const assessments = [...byUse.values()];
  result.useAssessments = assessments.map(({ suitability }) => ({
    intendedUse: suitability.intendedUse, status: suitability.status, score: suitability.score,
    reasons: [...suitability.negativeFactors, ...suitability.safety.triggers.map((trigger) => trigger.message)],
  }));
  // A use-specific guardrail can tighten the base result, never relax it.
  const restricted = assessments.find(({ recommendationMode }) => recommendationMode === "blocked") ??
    assessments.find(({ safetyStatus }) => safetyStatus === "needs_review");
  if (restricted) return {
    ...result, recommendationMode: restricted.recommendationMode, safetyStatus: restricted.safetyStatus,
    safetyConcerns: restricted.suitability.safety.triggers.map(({ rule, message }) => ({ field: rule, message })),
    manualReviewRequired: true, requiredInformation: issuesFor(restricted), useAssessments: [],
    nextAction: restricted.recommendationMode === "blocked" ?
      "Hentikan rencana pemrosesan dan hubungi moderator atau pengelola limbah yang berwenang." :
      "Klarifikasi risiko yang tercatat sebelum memproses material.",
  };

  const tools = buyer?.tools?.map(normalize);
  for (const recipe of recipes) {
    const assessment = byUse.get(recipe.intendedUse);
    if (!assessment) throw new Error("Profil penggunaan tidak tersedia.");
    const missing = issuesFor(assessment);
    const excluded: string[] = [];
    if (assessment.suitability.status === "not_recommended_for_intended_use") {
      excluded.push(...assessment.suitability.negativeFactors, "Material tidak memenuhi profil penggunaan ini.");
    }
    if (recipe.subtypes) {
      if (subtype.state !== "known") missing.push({ field: "materialSubtype", message: "Konfirmasi jenis material dari bukti lot." });
      else if (!recipe.subtypes.includes(subtype.value)) excluded.push("Jenis material tidak sesuai dengan resep.");
    }
    if (recipe.intendedUse === "textile_recycling" && subtype.state !== "known") {
      missing.push({ field: "materialSubtype", message: "Konfirmasi komposisi serat untuk pengolah." });
    }
    if (recipe.minimum.unit !== normalize(input.quantity.unit)) {
      missing.push({ field: "quantity", message: `Konfirmasi jumlah tersedia dalam ${recipe.minimum.unit}.` });
    } else if (input.quantity.value < recipe.minimum.value) {
      excluded.push(`Jumlah material di bawah minimum ${recipe.minimum.value} ${recipe.minimum.unit}.`);
    }
    const stock = resolveEvidence(input.recipeEvidence?.[recipe.id]);
    if (stock.state === "known" && !stock.value) excluded.push(`Syarat stok tidak terpenuhi. ${recipe.stockRequirement}`);
    if (stock.state === "conflicting") result.manualReviewRequired = true;
    if (stock.state !== "known") missing.push({
      field: `recipeEvidence.${recipe.id}`,
      message: stock.state === "conflicting" ? `Klarifikasi bukti stok yang bertentangan. ${recipe.stockRequirement}` :
        recipe.stockRequirement,
    });
    for (const label of recipe.disqualifyingConditions) {
      const observations = base.observations.filter((item) => item.label === label && item.provenance.source !== "model");
      if (observations.some((item) => item.status === "observed")) excluded.push(`Kondisi ${label} tidak sesuai dengan resep.`);
      else if (!observations.some((item) => item.status === "not_observed")) {
        missing.push({ field: label, message: `Perlu observasi ${label} untuk resep ini.` });
      }
    }
    if (recipe.tools.length && tools === undefined) {
      missing.push({ field: "buyer.tools", message: "Konfirmasi alat yang tersedia." });
    }
    const missingTools = tools === undefined ? [] : recipe.tools.filter((tool) => !tools.includes(normalize(tool)));
    if (missingTools.length) excluded.push(`Alat belum tersedia. ${missingTools.join(", ")}.`);
    const prohibitedProcesses = recipe.processes.filter((process) => buyer?.excludedProcesses?.includes(process));
    if (prohibitedProcesses.length) excluded.push(`Proses di luar batas pembeli. ${prohibitedProcesses.join(", ")}.`);
    if (buyer?.skill === undefined && recipe.difficulty !== "beginner") {
      missing.push({ field: "buyer.skill", message: "Konfirmasi keterampilan yang diperlukan." });
    } else if (buyer?.skill && skills.indexOf(buyer.skill) < skills.indexOf(recipe.difficulty)) {
      excluded.push("Tingkat keterampilan berada di bawah kebutuhan resep.");
    }
    if (buyer?.availableMinutes !== undefined) {
      if (!recipe.activeMinutes || recipe.activeMinutes.max > buyer.availableMinutes) {
        missing.push({ field: "buyer.availableMinutes", message: "Konfirmasi apakah waktu yang tersedia mencukupi." });
      }
      if (recipe.activeMinutes && recipe.activeMinutes.min > buyer.availableMinutes) excluded.push("Waktu di bawah minimum rencana kerja.");
    }
    if (excluded.length) {
      result.excluded.push({ id: recipe.id, intendedUse: recipe.intendedUse, reasons: excluded });
      continue;
    }
    const recipeEconomics = input.economics?.[recipe.id];
    if (recipeEconomics !== undefined && (!recipeEconomics || typeof recipeEconomics !== "object" || Array.isArray(recipeEconomics))) {
      invalid("asumsi ekonomi resep");
    }
    const economics = estimateEconomics({ ...recipeEconomics, materialPriceIdr: input.materialPriceIdr }, recipe.yieldUnit);
    const budget = buyer?.budgetIdr;
    if (budget !== undefined && economics.cost && economics.cost.min > budget) {
      result.excluded.push({ id: recipe.id, intendedUse: recipe.intendedUse, reasons: ["Biaya minimum melampaui anggaran."] });
      continue;
    }
    if (budget !== undefined && (!economics.cost || economics.cost.max > budget)) {
      missing.push({ field: "budgetIdr", message: "Konfirmasi biaya penuh agar seluruh rentang biaya sesuai anggaran." });
    }
    const eligible = assessment.recommendationMode === "ordinary" && missing.length === 0;
    const suitabilityScore = assessment.suitability.score;
    const factors: RankFactor[] = eligible ? [
      { factor: "suitability", points: .6 * (suitabilityScore ?? 0), maximum: 60, reason: "Skor khusus tujuan ini." },
      { factor: "stock", points: 10, maximum: 10, reason: "Jumlah dan persyaratan stok terkonfirmasi." },
      { factor: "tools", points: 10 / (1 + recipe.tools.length), maximum: 10,
        reason: "Kebutuhan alat terpenuhi. Resep dengan lebih sedikit alat mendapat lebih banyak poin." },
      { factor: "skill", points: buyer?.skill ? 10 : 0, maximum: 10, reason: buyer?.skill ?
        "Keterampilan yang dinyatakan mencukupi." : "Keterampilan belum dinyatakan untuk resep pemula." },
      { factor: "budget", points: budget === undefined ? 0 : budget === 0 ? 10 :
        10 * (1 - (economics.cost?.max ?? budget) / budget), maximum: 10, reason: budget === undefined ?
        "Anggaran belum dinyatakan." : "Lebih banyak poin jika sisa anggaran pada batas biaya tertinggi lebih besar." },
    ] : [];
    result.recommendations.push({
      id: recipe.id, productName: recipe.productName, description: recipe.description,
      materialCompatibility: { category: recipe.category, subtypes: recipe.subtypes,
        minimum: recipe.minimum, stockRequirement: recipe.stockRequirement },
      intendedUse: recipe.intendedUse, suitabilityScore, rank: null,
      rankScore: eligible ? Math.round(factors.reduce((sum, factor) => sum + factor.points, 0)) : null,
      rankingFactors: factors, eligibility: eligible ? "eligible" : "conditional", difficulty: recipe.difficulty,
      tools: recipe.tools, processes: recipe.processes, additionalMaterials: recipe.additionalMaterials, activeMinutes: recipe.activeMinutes,
      processingOverview: eligible ? recipe.steps : [],
      processingConstraints: eligible ? [...assessment.processingConstraints, ...recipe.constraints] : [],
      economics, requiredInformation: uniqueIssues(missing),
      safetyLimitations: eligible ? [...limitations, ...recipe.safety] : limitations,
      reasons: [...assessment.suitability.positiveFactors, ...assessment.suitability.negativeFactors],
      provenance: recipe.provenance, verification: recipe.verification,
      recommendationMode: eligible ? "ordinary" : "review_only", knowledgeBaseVersion, rulesetVersion: recommendationRulesVersion,
    });
  }

  result.recommendations.sort((a, b) => (b.rankScore ?? -1) - (a.rankScore ?? -1) || compareId(a, b));
  result.excluded.sort(compareId);
  const hasEligible = result.recommendations.some(({ eligibility }) => eligibility === "eligible");
  result.requiredInformation = uniqueIssues([...result.requiredInformation,
    ...result.recommendations.flatMap((item) => item.requiredInformation)]);
  result.manualReviewRequired ||= assessments.some(({ suitability }) => suitability.manualReviewRequired);
  result.recommendationMode = hasEligible ? "ordinary" : "review_only";
  if (hasEligible) result.nextAction = null;
  result.recommendations = result.recommendations.slice(0, input.maxResults ?? 5).map((item, index) => ({
    ...item, rank: item.eligibility === "eligible" ? index + 1 : null,
  }));
  return result;
}
