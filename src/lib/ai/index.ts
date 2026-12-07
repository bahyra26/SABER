export type {
  MaterialAnalysis,
  PhotoAnalysisEntry,
  PhotoVisualSafety,
  VisualSafetySummary,
} from "./material-classifier";
export {
  aggregatePhotoAnalyses,
  mergeVisualSafety,
  type MultiPhotoConsistency,
  type VisualHazardKey,
  type VisualSafetySource,
  type VisualSafetyVerdict,
} from "./classification-policy";
export { createAiAnalysis, toClientOnnxAnalysis, aiSchemaVersion, type AiAnalysis } from "./analysis-contract";
export type { MaterialClassificationResult } from "./browser";
export * from "./material-condition";
export { assessMaterialSafety, materialSafetyPolicy, riskIndicators,
  type Evidence, type EvidenceProvenance, type MaterialSafetyInput, type SafetyAssessment,
  type SafetyStatus, type RiskIndicator } from "./material-safety";
export { assessMaterialSuitability, prepareUpcyclingInput, suitabilityRules,
  type MaterialSuitabilityInput, type MaterialSuitabilityAssessment, type UpcyclingAssessmentInput } from "./material-suitability";
export * from "./upcycling";
export { assessMaterialIntelligence, materialFromReports, materialCapabilities,
  type MaterialReport, type RecordedMaterialReport, type MaterialIntelligenceResult } from "./material-intelligence";
