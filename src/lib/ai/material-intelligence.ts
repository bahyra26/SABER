import { materialCategories, materialModelVersion } from "../materials";
import { conditionLabels, type ConditionObservation } from "./material-condition";
import type { MaterialAnalysis } from "./material-classifier";
import { invalid, riskIndicators, type Evidence, type EvidenceProvenance, type RiskIndicator } from "./material-safety";
import { prepareUpcyclingInput, type MaterialSuitabilityInput, type UpcyclingAssessmentInput } from "./material-suitability";

export const reportConditionStatuses = ["observed", "not_observed", "unknown", "not_observable"] as const;
type ReportConditionStatus = (typeof reportConditionStatuses)[number];

export type MaterialReport = {
  origin?: string | null;
  materialSubtype?: string | null;
  moisture?: "dry" | "damp" | "wet" | null;
  storageDays?: number | null;
  storageConditions?: "protected" | "exposed" | null;
  chemicalTreatment?: boolean | null;
  previousPlasticUse?: "ordinary" | "chemical" | "medical" | null;
  risks?: Partial<Record<RiskIndicator, boolean | null>>;
  observations?: Partial<Record<ConditionObservation["label"], ReportConditionStatus>>;
};

export type RecordedMaterialReport = { report: MaterialReport; provenance: EvidenceProvenance };
type ConfirmedMaterial = Pick<MaterialSuitabilityInput, "materialCategory" | "materialName" | "materialProvenance">;

export function materialFromReports(confirmed: ConfirmedMaterial, reports: readonly RecordedMaterialReport[]):
  Omit<MaterialSuitabilityInput, "intendedUse"> {
  function evidence<T>(read: (report: MaterialReport) => T | null | undefined): Evidence<T>[] {
    return reports.flatMap(({ report, provenance }): Evidence<T>[] => {
      const value = read(report);
      return value === undefined ? [] : value === null ? [{ state: "unknown", provenance }] :
        [{ state: "known", value, provenance }];
    });
  }
  const observations = reports.flatMap(({ report, provenance }) => conditionLabels.flatMap((label) => {
    const status = report.observations?.[label];
    return status === undefined ? [] : [{ label, status, provenance }];
  }));
  return {
    ...confirmed, modelAvailability: "unavailable", observations,
    risks: Object.fromEntries(riskIndicators.map((risk) => [risk, evidence((report) => report.risks?.[risk])])),
    origin: evidence((report) => report.origin?.trim() ?? report.origin),
    materialSubtype: evidence((report) => report.materialSubtype?.trim() ?? report.materialSubtype),
    moisture: evidence((report) => report.moisture),
    storageDays: evidence((report) => report.storageDays),
    storageConditions: evidence((report) => report.storageConditions),
    chemicalTreatment: evidence((report) => report.chemicalTreatment),
    previousPlasticUse: evidence((report) => report.previousPlasticUse),
  };
}

export const materialCapabilities = {
  materialClassification: { status: "experimental_local", classes: materialCategories, modelVersion: materialModelVersion },
  visualConditionClassification: { status: "unavailable" },
  safety: { status: "rule_based" },
  suitability: { status: "provisional_deterministic" },
  upcycling: { status: "provisional_knowledge_base" },
} as const;

export function assessMaterialIntelligence(input: {
  material: Omit<MaterialSuitabilityInput, "intendedUse">;
  quantity: UpcyclingAssessmentInput["availableQuantity"];
  intendedUse?: string;
  classification?: MaterialAnalysis;
}) {
  if (!input?.material) invalid("material");
  const selectedUse = input.intendedUse?.trim();
  if (input.intendedUse !== undefined && !selectedUse) invalid("tujuan penggunaan");
  const assessed = prepareUpcyclingInput({ ...input.material, intendedUse: selectedUse ?? "listing_review" }, input.quantity);
  const classification = input.classification ?? null;
  const suggestedCategory = classification && classification.status !== "error" ? classification.predictedCategory : null;
  return {
    classification,
    confirmedCategory: assessed.materialCategory,
    sellerCorrected: suggestedCategory === null || assessed.materialCategory === "unknown" ? null :
      suggestedCategory !== assessed.materialCategory,
    conditionModelStatus: materialCapabilities.visualConditionClassification.status,
    safety: assessed.suitability.safety,
    suitability: selectedUse ? assessed.suitability : null,
    recommendationMode: assessed.recommendationMode,
    manualReviewRequired: assessed.suitability.manualReviewRequired,
    missingInformation: assessed.missingInformation,
    conflicts: assessed.suitability.conflicts,
    safetyPolicyVersion: assessed.suitability.safetyPolicyVersion,
    suitabilityRulesetVersion: assessed.suitability.rulesetVersion,
  };
}

export type MaterialIntelligenceResult = ReturnType<typeof assessMaterialIntelligence>;
