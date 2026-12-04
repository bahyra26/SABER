import { knowledgeBase } from "./knowledge-base";
import { recommendUpcycling, type Recommendation, type RecommendationResult } from "./recommendation-engine";
import { skills, type UpcyclingInput } from "./types";

export type ConsultationRequest =
  | { kind: "products" | "easiest" | "fewest_tools" | "budget" | "missing_information" }
  | { kind: "additional_materials"; recipeId: string }
  | { kind: "suitability"; intendedUse: string }
  | { kind: "unsupported"; query: string };

export type ConsultationResult =
  | { status: "unsupported"; message: string }
  | { status: "answered" | "unavailable"; message: string; assessment: RecommendationResult;
      focusedRecommendation: Recommendation | null };

export function consultUpcycling(input: UpcyclingInput, request: ConsultationRequest): ConsultationResult {
  switch (request?.kind) {
    case "products":
    case "easiest":
    case "fewest_tools":
    case "budget":
    case "missing_information":
    case "additional_materials":
    case "suitability":
      break;
    default:
      return { status: "unsupported", message: "Pertanyaan ini di luar topik konsultasi yang didukung." };
  }

  const buyer = {
    ...input.buyer,
    ...(request.kind === "suitability" && { intendedUse: request.intendedUse }),
    ...(request.kind === "additional_materials" && { goalRecipeId: request.recipeId }),
  };
  const assessment = recommendUpcycling({
    ...input, buyer,
    ...(request.kind !== "products" && { maxResults: knowledgeBase.length }),
  });
  const respond = (message: string, focusedRecommendation: Recommendation | null = null,
    status: "answered" | "unavailable" = "answered"): ConsultationResult =>
    ({ status, message, assessment, focusedRecommendation });

  if (assessment.recommendationMode === "blocked") return respond(assessment.nextAction ?? "", null, "unavailable");
  if (request.kind === "products") return respond(assessment.nextAction ?? "Opsi yang paling sesuai tampil lebih dulu.");
  if (request.kind === "missing_information") return respond(assessment.requiredInformation.length ?
    "Periksa daftar informasi yang perlu dikonfirmasi." : "Tidak ada data tambahan yang diminta untuk opsi yang ditampilkan.");
  if (request.kind === "suitability") return respond(assessment.recommendationMode === "ordinary" ?
    "Ada opsi yang memenuhi syarat untuk tujuan ini." : assessment.nextAction ?? "Periksa hasil penilaian per tujuan.");
  const eligible = assessment.recommendations.filter((item) => item.eligibility === "eligible");
  let focused: Recommendation | undefined;
  switch (request.kind) {
    case "easiest":
      focused = eligible.sort((a, b) => skills.indexOf(a.difficulty) - skills.indexOf(b.difficulty))[0];
      break;
    case "fewest_tools":
      focused = eligible.sort((a, b) => a.tools.length - b.tools.length)[0];
      break;
    case "budget":
      if (buyer.budgetIdr === undefined) return respond("Masukkan anggaran dalam rupiah untuk satu batch.", null, "unavailable");
      focused = eligible.sort((a, b) => (a.economics.cost?.max ?? Infinity) - (b.economics.cost?.max ?? Infinity))[0];
      break;
    case "additional_materials":
      focused = eligible[0];
      break;
  }
  return focused ? respond(focused.productName, focused) :
    respond(assessment.nextAction ?? "Belum ada opsi yang memenuhi syarat.", null, "unavailable");
}
