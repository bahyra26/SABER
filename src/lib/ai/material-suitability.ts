import { materialCategories, type MaterialCategory } from "../materials";
import { conditionLabels, type ConditionAssessmentInput, type ConditionLabel } from "./material-condition";
import {
  assessMaterialSafety, invalid, materialSafetyPolicy, resolveEvidence, riskIndicators, summarizePolicy, textValue,
  validateEvidence, validateProvenance, type Evidence, type EvidenceProvenance, type MaterialSafetyInput,
  type MaterialSafetyPolicy,
} from "./material-safety";

type Moisture = "dry" | "damp" | "wet";
type Storage = "protected" | "exposed";
type PreviousUse = "ordinary" | "chemical" | "medical";
type FactorId = "compatibility" | "physical_condition" | "moisture_storage" | "processing";
type ConditionRule = { label: ConditionLabel; whenObserved: number; reason: string; incompatible?: boolean };
type UseProfile = {
  category: MaterialCategory;
  conditions: readonly ConditionRule[];
  moisture: Readonly<Record<Moisture, number>>;
  storage?: { exposed: number; maxDays?: number; beyondDays?: number };
  subtypes?: readonly string[];
  constraints: readonly string[];
};

const dryUse = { dry: 1, damp: .65, wet: .25 };
const dryStorage = { exposed: .65 };
const woodDamage = { label: "physical_damage", whenObserved: .35,
  reason: "Retak atau patah dapat membatasi penggunaan kayu. Periksa bagian yang akan dipakai." } as const;
const textureDamage = { label: "physical_damage", whenObserved: .65,
  reason: "Robekan perlu dipertimbangkan terhadap kebutuhan ukuran dan bentuk produk." } as const;

export type SuitabilityRules = {
  version: string;
  candidateThreshold: number;
  weights: Readonly<Record<FactorId, number>>;
  profiles: Readonly<Record<string, UseProfile>>;
  safety: MaterialSafetyPolicy;
};

export const suitabilityRules = {
  version: "sisa-suitability-v1",
  candidateThreshold: 75,
  weights: { compatibility: 40, physical_condition: 25, moisture_storage: 20, processing: 15 },
  safety: materialSafetyPolicy,
  profiles: {
    composting: {
      category: "organic",
      conditions: [{ label: "visible_decay", whenObserved: 1,
        reason: "Penguraian dapat sesuai untuk pengomposan jika riwayat bahan dan syarat proses terpenuhi." }],
      moisture: { dry: .8, damp: 1, wet: .6 },
      storage: { exposed: .65, maxDays: 7, beyondDays: .7 },
      constraints: ["Evaluasi persyaratan proses pengomposan dan riwayat bahan sebelum penggunaan."],
    },
    organic_non_food: {
      category: "organic",
      conditions: [{ label: "visible_decay", whenObserved: .3,
        reason: "Penguraian dapat mengurangi kecocokan untuk penggunaan nonpangan ini." }],
      moisture: dryUse,
      storage: { exposed: .65, maxDays: 3, beyondDays: .65 },
      constraints: ["Konfirmasi persyaratan pengolah untuk penggunaan nonpangan ini."],
    },
    textile_craft: {
      category: "textile",
      conditions: [textureDamage, { label: "visible_stains", whenObserved: .5,
        reason: "Noda dapat membatasi pemakaian ulang tanpa penyortiran." }],
      moisture: dryUse,
      constraints: ["Periksa ukuran potongan dan kebutuhan penyortiran berdasarkan noda."],
    },
    textile_recycling: {
      category: "textile",
      conditions: [{ label: "visible_stains", whenObserved: .7,
        reason: "Periksa apakah pengolah menerima tekstil dengan noda yang dilaporkan." }],
      moisture: dryUse,
      constraints: ["Konfirmasi komposisi serat dan persyaratan pengolah sebelum pencampuran."],
    },
    wood_furniture: {
      category: "wood",
      conditions: [{ ...woodDamage, whenObserved: 0, incompatible: true,
        reason: "Kayu retak atau patah tidak direkomendasikan untuk komponen furnitur dalam profil ini." },
      { label: "visible_decay", whenObserved: .2,
        reason: "Kerusakan jaringan kayu perlu diperiksa sebelum penggunaan furnitur." }],
      moisture: dryUse, storage: dryStorage,
      constraints: ["Profil furnitur hanya untuk komponen nonstruktural. Periksa dimensi dan integritas secara langsung."],
    },
    wood_non_structural_craft: {
      category: "wood",
      conditions: [woodDamage, { label: "visible_decay", whenObserved: .4,
        reason: "Pisahkan bagian kayu yang mengalami pelapukan dan periksa bagian yang akan dipakai." }],
      moisture: dryUse, storage: dryStorage,
      constraints: ["Gunakan hanya untuk kebutuhan kerajinan nonstruktural."],
    },
    plastic_shredding: {
      category: "plastic",
      conditions: [{ label: "physical_damage", whenObserved: 1,
        reason: "Plastik remuk masih bisa dipertimbangkan untuk pencacahan bila pengolah menerima polimernya." }],
      moisture: dryUse, subtypes: ["pet", "hdpe", "ldpe", "pp"],
      constraints: ["Konfirmasi kode resin dan persyaratan pengolah. Pisahkan berdasarkan jenis polimer."],
    },
  },
} as const satisfies SuitabilityRules;

export type MaterialSuitabilityInput = ConditionAssessmentInput & MaterialSafetyInput & {
  materialName: string | null;
  intendedUse: string;
  materialProvenance: EvidenceProvenance;
  materialSubtype?: readonly Evidence<string>[];
  origin?: readonly Evidence<string>[];
  storageDays?: readonly Evidence<number>[];
  storageConditions?: readonly Evidence<Storage>[];
  moisture?: readonly Evidence<Moisture>[];
  chemicalTreatment?: readonly Evidence<boolean>[];
  previousPlasticUse?: readonly Evidence<PreviousUse>[];
};

type Factor = {
  id: FactorId;
  weight: number;
  score: number | null;
  message: string;
  evidence: readonly EvidenceProvenance[];
};

export type SuitabilityStatus = "suitable_candidate" | "needs_review" |
  "not_recommended_for_intended_use" | "insufficient_information" | "blocked";

export type MaterialSuitabilityAssessment = {
  score: number | null;
  status: SuitabilityStatus;
  intendedUse: string;
  safety: ReturnType<typeof assessMaterialSafety>;
  factors: Factor[];
  positiveFactors: string[];
  negativeFactors: string[];
  missingInformation: { field: string; state: "unknown" | "not_assessed"; message: string }[];
  conflicts: string[];
  manualReviewRequired: boolean;
  evidenceCompleteness: { resolved: number; required: number };
  evidence: MaterialSuitabilityInput;
  rulesetVersion: string;
  safetyPolicyVersion: string;
  limitations: readonly string[];
};

function validateInput(input: MaterialSuitabilityInput) {
  if (!input || (input.materialName !== null && !textValue(input.materialName)) ||
      !textValue(input.intendedUse)) invalid("nama atau tujuan penggunaan");
  if (input.materialCategory !== "unknown" && !materialCategories.includes(input.materialCategory)) invalid("kategori material");
  if (!["available", "unavailable", "not_run"].includes(input.modelAvailability)) invalid("status model");
  validateProvenance(input.materialProvenance, "konfirmasi material");
  if (!["seller", "human_review"].includes(input.materialProvenance.source)) invalid("konfirmasi material");
  if (!Array.isArray(input.observations)) invalid("observasi kondisi");
  for (const observation of input.observations) {
    if (!observation || !conditionLabels.includes(observation.label) ||
        !["observed", "not_observed", "unknown", "not_observable", "not_assessed"].includes(observation.status) ||
        (observation.status === "not_assessed" && !["unsupported", "insufficient_evidence"].includes(observation.reason))) {
      invalid("observasi kondisi");
    }
    validateProvenance(observation.provenance, "observasi kondisi");
  }
  validateEvidence(input.materialSubtype, textValue, "jenis material");
  validateEvidence(input.origin, textValue, "asal material");
  validateEvidence(input.storageDays, (v) => Number.isSafeInteger(v) && v >= 0, "durasi penyimpanan");
  validateEvidence(input.storageConditions, (v) => ["protected", "exposed"].includes(v), "kondisi penyimpanan");
  validateEvidence(input.moisture, (v) => ["dry", "damp", "wet"].includes(v), "kelembapan");
  validateEvidence(input.chemicalTreatment, (v) => typeof v === "boolean", "perlakuan kimia");
  validateEvidence(input.previousPlasticUse, (v) => ["ordinary", "chemical", "medical"].includes(v), "riwayat plastik");
}

function conditionEvidence(input: MaterialSuitabilityInput, label: ConditionLabel): Evidence<boolean>[] {
  return input.observations.flatMap((item): Evidence<boolean>[] => {
    if (item.label !== label || item.provenance.source === "model") return [];
    if (item.status === "observed" || item.status === "not_observed") {
      return [{ provenance: item.provenance, state: "known", value: item.status === "observed" }];
    }
    return [{ provenance: item.provenance, state: item.status === "unknown" ? "unknown" : "not_assessed" }];
  });
}

const restrictedUses = ["food", "animal_feed", "structural"] as const;
const limitations = [
  "Skor bersifat sementara dan bergantung pada informasi yang diberikan.",
  "Hasil tidak menetapkan keamanan konsumsi, kekuatan struktural, atau keamanan kimia dan mikrobiologi.",
  "Keputusan moderasi tetap diperlukan untuk publikasi.",
] as const;

export function assessMaterialSuitability(
  input: MaterialSuitabilityInput, rules: SuitabilityRules = suitabilityRules,
): MaterialSuitabilityAssessment {
  validateInput(input);
  if (!Number.isFinite(rules.candidateThreshold) || rules.candidateThreshold < 0 ||
      rules.candidateThreshold > 100) invalid("ambang penilaian");
  const safety = assessMaterialSafety(input, rules.safety);
  const triggers = [...safety.triggers];
  const missingInformation: MaterialSuitabilityAssessment["missingInformation"] = [];
  const conflicts: string[] = [];
  const factors: Factor[] = [];
  const positives: string[] = [];
  const negatives: string[] = [];
  let required = 0;
  let resolved = 0;
  let criticalMissing = false;
  let incompatible = false;
  const intendedUse = input.intendedUse.trim();
  const profile = Object.hasOwn(rules.profiles, intendedUse) ? rules.profiles[intendedUse] : undefined;

  function resolve<T>(field: string, label: string, items?: readonly Evidence<T>[], critical = true) {
    const result = resolveEvidence(items);
    if (critical) {
      required++;
      if (result.state === "known") resolved++;
    }
    if (result.state === "conflicting") conflicts.push(field);
    if (result.state === "unknown" || result.state === "not_assessed") {
      if (critical) criticalMissing = true;
      missingInformation.push({ field, state: result.state, message: `Informasi ${label} belum tersedia.` });
    }
    return result;
  }
  function addFactor(id: FactorId, score: number | null, message: string, evidence: readonly EvidenceProvenance[]) {
    if ((score !== null && (!Number.isFinite(score) || score < 0 || score > 1)) ||
        !Number.isFinite(rules.weights[id]) || rules.weights[id] <= 0 ||
        rules.weights[id] > 100) invalid("aturan penilaian");
    factors.push({ id, weight: rules.weights[id], score, message, evidence });
    if (score === 1) positives.push(message);
    if (score !== null && score < 1) negatives.push(message);
  }

  for (const key of riskIndicators) {
    resolve(`risk.${key}`, rules.safety.indicators[key].label, input.risks[key]);
  }
  if (input.materialCategory === "wood") {
    const result = resolve("chemicalTreatment", "perlakuan kimia kayu", input.chemicalTreatment);
    const reports = input.chemicalTreatment?.filter((item) => item.state === "known" && item.value) ?? [];
    if (reports.length || result.state !== "known") triggers.push({
      rule: reports.length ? "wood_chemical_treatment" : "missing:chemicalTreatment", status: "needs_review",
      message: "Riwayat perlakuan kimia kayu perlu ditinjau.", evidence: result.evidence,
    });
  }
  if (input.materialCategory === "plastic") {
    const result = resolve("previousPlasticUse", "penggunaan sebelumnya pada plastik", input.previousPlasticUse);
    const uses = input.previousPlasticUse ?? [];
    for (const value of ["chemical", "medical"] as const) {
      const reports = uses.filter((item) => item.state === "known" && item.value === value);
      if (reports.length) triggers.push({
        rule: `plastic_previous_${value}_use`, status: value === "medical" ? "blocked" : "needs_review",
        message: value === "medical" ? "Plastik dilaporkan pernah digunakan untuk keperluan medis." :
          "Riwayat penggunaan plastik untuk bahan kimia perlu ditinjau.",
        evidence: reports.map((item) => item.provenance),
      });
    }
    if (result.state !== "known") triggers.push({
      rule: "missing:previousPlasticUse", status: "needs_review",
      message: "Riwayat penggunaan plastik belum jelas.", evidence: result.evidence,
    });
  }
  const origin = resolve("origin", "asal material", input.origin);
  if (input.materialCategory === "unknown") {
    required++;
    criticalMissing = true;
    missingInformation.push({ field: "materialCategory", state: "unknown", message: "Kategori material belum dikonfirmasi." });
  } else {
    required++;
    resolved++;
  }
  required++;
  if (input.materialName === null) {
    criticalMissing = true;
    missingInformation.push({ field: "materialName", state: "unknown", message: "Nama spesifik material belum tersedia." });
  } else {
    resolved++;
  }
  if (restrictedUses.some((use) => use === intendedUse)) triggers.push({
    rule: "intended_use_requires_specialist", status: "needs_review",
    message: "Tujuan penggunaan ini memerlukan penilaian ahli di luar cakupan asesmen.", evidence: [input.materialProvenance],
  });
  for (const label of conditionLabels) {
    if (!(profile?.category === input.materialCategory && profile.conditions.some((rule) => rule.label === label)) &&
        resolveEvidence(conditionEvidence(input, label)).state === "conflicting") conflicts.push(label);
  }

  if (profile && input.materialCategory === profile.category) {
    addFactor("compatibility", 1, "Kategori yang dikonfirmasi sesuai dengan profil penggunaan.", [input.materialProvenance]);
    const conditions = profile.conditions.map((rule) => ({
      rule, result: resolve(rule.label, `kondisi ${rule.label}`, conditionEvidence(input, rule.label)),
    }));
    const observed = conditions.filter(({ result }) => result.state === "known" && result.value);
    incompatible = observed.some(({ rule }) => rule.incompatible);
    const conditionScore = conditions.some(({ result }) => result.state !== "known") ? null :
      Math.min(1, ...observed.map(({ rule }) => rule.whenObserved));
    addFactor("physical_condition", conditionScore, observed.length ? observed.map(({ rule }) => rule.reason).join(" ") :
      conditionScore === null ? "Observasi kondisi untuk penggunaan ini belum lengkap." :
        "Bukti kondisi mencakup tanda yang relevan dengan penggunaan ini.", conditions.flatMap(({ result }) => result.evidence));

    const moisture = resolve("moisture", "kelembapan yang dilaporkan", input.moisture);
    const storage = profile.storage ? resolve("storageConditions", "kondisi penyimpanan", input.storageConditions) : undefined;
    const days = profile.storage?.maxDays === undefined ? undefined :
      resolve("storageDays", "durasi penyimpanan", input.storageDays);
    const moistureScore = moisture.state === "known" && (!storage || storage.state === "known") &&
      (!days || days.state === "known") ? Math.min(
      profile.moisture[moisture.value],
      storage?.value === "exposed" ? profile.storage?.exposed ?? 1 : 1,
      days && profile.storage?.maxDays !== undefined && days.value > profile.storage.maxDays ?
        profile.storage.beyondDays ?? 1 : 1,
    ) : null;
    const storageReasons: string[] = [];
    if (moisture.state === "known" && profile.moisture[moisture.value] < 1) {
      storageReasons.push("Kelembapan yang dilaporkan kurang sesuai untuk profil ini.");
    }
    if (storage?.state === "known" && storage.value === "exposed") storageReasons.push("Penyimpanan dilaporkan terbuka.");
    if (days?.state === "known" && profile.storage?.maxDays !== undefined && days.value > profile.storage.maxDays) {
      storageReasons.push("Durasi penyimpanan melebihi ambang peninjauan profil ini.");
    }
    addFactor("moisture_storage", moistureScore, storageReasons.join(" ") || (moistureScore === null ?
      "Data kelembapan atau penyimpanan yang diperlukan belum lengkap." :
      "Kelembapan dan data penyimpanan yang diperlukan sesuai profil."),
    [...moisture.evidence, ...storage?.evidence ?? [], ...days?.evidence ?? []]);

    const normalizedSubtype = input.materialSubtype?.map((item) => item.state === "known" ?
      { ...item, value: item.value.trim().toLowerCase() } : item);
    const subtype = profile.subtypes ? resolve("materialSubtype", "jenis polimer", normalizedSubtype) : undefined;
    const composition = intendedUse === "textile_recycling" ?
      resolve("materialSubtype", "komposisi serat", normalizedSubtype, false) : undefined;
    const compatibleSubtype = subtype?.state === "known" && profile.subtypes?.includes(subtype.value);
    const processingScore = subtype ? subtype.state !== "known" ? null : compatibleSubtype ? 1 : 0 :
      origin.state !== "known" ? null : composition && composition.state !== "known" ? 0 : 1;
    if (subtype && processingScore === 0) incompatible = true;
    addFactor("processing", processingScore, processingScore === 0 ? subtype ? "Jenis polimer di luar profil pengolah." :
      "Komposisi serat belum diketahui. Poin pengolahan belum diberikan." :
      processingScore === null ? "Jenis material atau informasi proses perlu dikonfirmasi." :
        profile.constraints.join(" "), [...origin.evidence, ...subtype?.evidence ?? [], ...composition?.evidence ?? []]);
  } else if (input.materialCategory !== "unknown" || !profile) {
    addFactor("compatibility", 0, profile ? "Kategori material tidak sesuai dengan profil penggunaan." :
      "Belum ada profil asesmen untuk tujuan penggunaan ini.", [input.materialProvenance]);
    incompatible = true;
  }
  const safetyResult = { ...safety, ...summarizePolicy(triggers) };
  const anyReportedRisk = triggers.some((trigger) => !trigger.rule.startsWith("missing:"));
  const total = factors.reduce((sum, factor) => sum + factor.weight, 0);
  const score = profile && safetyResult.status === "no_known_policy_trigger" && !criticalMissing &&
    !conflicts.length && total &&
    factors.every((factor) => factor.score !== null) ?
    Math.round(100 * factors.reduce((sum, factor) => sum + factor.weight * (factor.score ?? 0), 0) / total) : null;
  const status: SuitabilityStatus = safetyResult.status === "blocked" ? "blocked" :
    conflicts.length || anyReportedRisk ? "needs_review" :
    criticalMissing ? "insufficient_information" :
    !profile ? "not_recommended_for_intended_use" :
    score === null ? "insufficient_information" :
    incompatible || score < rules.candidateThreshold ? "not_recommended_for_intended_use" : "suitable_candidate";

  return {
    score, status, intendedUse, safety: safetyResult, factors, positiveFactors: positives, negativeFactors: negatives,
    missingInformation, conflicts, manualReviewRequired: safetyResult.requiresManualReview || conflicts.length > 0 ||
      status === "insufficient_information" || criticalMissing,
    evidenceCompleteness: { resolved, required },
    evidence: {
      materialCategory: input.materialCategory, materialName: input.materialName, intendedUse,
      materialProvenance: input.materialProvenance, observations: input.observations,
      modelAvailability: input.modelAvailability, risks: input.risks,
      ...(input.origin && { origin: input.origin }),
      ...(input.materialSubtype && { materialSubtype: input.materialSubtype }),
      ...(input.moisture && { moisture: input.moisture }),
      ...(input.storageDays && { storageDays: input.storageDays }),
      ...(input.storageConditions && { storageConditions: input.storageConditions }),
      ...(input.chemicalTreatment && { chemicalTreatment: input.chemicalTreatment }),
      ...(input.previousPlasticUse && { previousPlasticUse: input.previousPlasticUse }),
      ...(input.moderation && { moderation: input.moderation }),
    },
    rulesetVersion: rules.version, safetyPolicyVersion: rules.safety.version, limitations,
  };
}

export type UpcyclingAssessmentInput = {
  materialCategory: MaterialSuitabilityInput["materialCategory"];
  materialName: MaterialSuitabilityInput["materialName"];
  availableQuantity: { value: number; unit: string };
  observations: ConditionAssessmentInput["observations"];
  intendedUse: string;
  suitability: MaterialSuitabilityAssessment;
  safetyStatus: MaterialSuitabilityAssessment["safety"]["status"];
  missingInformation: MaterialSuitabilityAssessment["missingInformation"];
  processingConstraints: readonly string[];
  recommendationMode: "ordinary" | "review_only" | "blocked";
};

export function prepareUpcyclingInput(
  input: MaterialSuitabilityInput, availableQuantity: UpcyclingAssessmentInput["availableQuantity"],
  rules: SuitabilityRules = suitabilityRules,
): UpcyclingAssessmentInput {
  if (!availableQuantity || !Number.isFinite(availableQuantity.value) || availableQuantity.value <= 0 ||
      !textValue(availableQuantity.unit)) invalid("jumlah material");
  const suitability = assessMaterialSuitability(input, rules);
  const profile = Object.hasOwn(rules.profiles, suitability.intendedUse) ? rules.profiles[suitability.intendedUse] : undefined;
  return {
    materialCategory: input.materialCategory, materialName: input.materialName, availableQuantity,
    observations: input.observations, intendedUse: suitability.intendedUse, suitability,
    safetyStatus: suitability.safety.status, missingInformation: suitability.missingInformation,
    processingConstraints: suitability.status === "blocked" ? [] : profile?.constraints ?? [],
    recommendationMode: suitability.status === "blocked" ? "blocked" :
      suitability.status === "suitable_candidate" ? "ordinary" : "review_only",
  };
}
