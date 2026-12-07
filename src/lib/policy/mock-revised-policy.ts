import type { MaterialIntelligenceResult, MaterialReport } from "../ai";
import { categoryNames, type SellerCategory } from "../materials";
import { assessClassification } from "../ai/classification-policy";
import type {
  BlacklistKey,
  BlacklistSignalState,
  DeliveryMethod,
  ImpactPeriod,
  ImpactSummary,
  MaterialCharacteristics,
  MaterialVM,
  OrderVM,
  PolicyOverlayResult,
  RevisedBlacklistChecklist,
  ReviewerReportRecord,
} from "../../types/domain";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export const MOCK_REVISED_POLICY_CONFIG = {
  policyVersion: "saber-revisi-mock-v2-provisional",
  perishableDurationMs: 24 * HOUR_MS,
  dryDurableDurationMs: 7 * DAY_MS,
  perishableMaxRadiusKm: 15,
  provisionalConfidenceThreshold: 0.75,
  demoCityPlaceholder: "Surabaya",
} as const;

export const MANDATORY_SELLER_DECLARATION_TEXT =
  "Saya menyatakan bahwa bahan yang saya unggah tidak mengandung bahan terlarang sesuai kebijakan SABER (Sisa Bermanfaat).";

export const REVISED_BLACKLIST_ITEMS: readonly {
  key: BlacklistKey;
  title: string;
  examples: string;
}[] = [
  {
    key: "hazardous_chemical_b3",
    title: "Bahan kimia berbahaya / B3",
    examples: "Cat kimia, pelarut, tiner, oli atau minyak berbahaya.",
  },
  {
    key: "medical_waste",
    title: "Limbah medis",
    examples: "Jarum suntik, infus, masker/perban medis, botol obat atau cairan klinik.",
  },
  {
    key: "severe_decay_or_mold",
    title: "Bahan busuk berat atau berjamur",
    examples: "Bahan organik atau basah yang mengalami pembusukan berat atau berjamur.",
  },
  {
    key: "unseparated_sharps_or_hazardous_metal",
    title: "Tercampur benda tajam atau logam berbahaya yang belum dipisahkan",
    examples: "Paku, pecahan kaca, silet, atau serpihan logam tajam di dalam bahan.",
  },
  {
    key: "hazardous_packaging",
    title: "Bekas kemasan bahan berbahaya",
    examples: "Jeriken/drum/botol eks pestisida, bahan kimia industri, atau B3.",
  },
  {
    key: "illegal_goods",
    title: "Bahan yang perdagangannya dilarang hukum Indonesia",
    examples: "Barang terlarang menurut peraturan perundang-undangan yang berlaku.",
  },
] as const;

function combineSignal(
  sellerSignal: BlacklistSignalState | undefined,
  reviewerSignal: BlacklistSignalState | undefined,
): BlacklistSignalState {
  if (reviewerSignal === "present" || sellerSignal === "present") return "present";
  if (reviewerSignal && sellerSignal && reviewerSignal !== sellerSignal) return "suspected_or_unknown";
  if (reviewerSignal) return reviewerSignal;
  if (sellerSignal) return sellerSignal;
  return "suspected_or_unknown";
}

function deriveChecklistSignals(input: {
  category: SellerCategory;
  sellerReport?: MaterialReport;
  reviewerReport?: ReviewerReportRecord;
  sellerBlacklistChecklist?: RevisedBlacklistChecklist;
  reviewerBlacklistChecklist?: RevisedBlacklistChecklist;
}): Record<BlacklistKey, BlacklistSignalState> {
  const sRep = input.sellerReport;
  const rRep = input.reviewerReport?.report;
  const sChk = input.sellerBlacklistChecklist ?? {};
  const rChk = input.reviewerBlacklistChecklist ?? {};

  const boolPairToSignal = (
    sellerVal: boolean | null | undefined,
    reviewerVal: boolean | null | undefined,
    fallbackChecklistSeller?: BlacklistSignalState,
    fallbackChecklistReviewer?: BlacklistSignalState,
  ): BlacklistSignalState => {
    const sMapped: BlacklistSignalState | undefined =
      fallbackChecklistSeller ??
      (sellerVal === true ? "present" : sellerVal === false ? "absent" : sellerVal === null ? "suspected_or_unknown" : undefined);
    const rMapped: BlacklistSignalState | undefined =
      fallbackChecklistReviewer ??
      (reviewerVal === true ? "present" : reviewerVal === false ? "absent" : reviewerVal === null ? "suspected_or_unknown" : undefined);
    return combineSignal(sMapped, rMapped);
  };

  // 1. hazardous_chemical_b3
  let chemicalSignal = boolPairToSignal(
    sRep?.risks?.hazardous_chemical_residue,
    rRep?.risks?.hazardous_chemical_residue,
    sChk.hazardous_chemical_b3,
    rChk.hazardous_chemical_b3,
  );
  if (input.category === "wood") {
    const sTreat = sRep?.chemicalTreatment;
    const rTreat = rRep?.chemicalTreatment;
    if (sTreat === true || rTreat === true) {
      if (chemicalSignal === "absent") chemicalSignal = "suspected_or_unknown";
    } else if (chemicalSignal === "absent" && sTreat == null && rTreat == null) {
      chemicalSignal = "suspected_or_unknown";
    }
  }

  // 2. medical_waste
  const sMedical =
    sRep?.risks?.medical_waste === true || sRep?.previousPlasticUse === "medical"
      ? true
      : sRep?.risks?.medical_waste;
  const rMedical =
    rRep?.risks?.medical_waste === true || rRep?.previousPlasticUse === "medical"
      ? true
      : rRep?.risks?.medical_waste;
  const medicalSignal = boolPairToSignal(
    sMedical,
    rMedical,
    sChk.medical_waste,
    rChk.medical_waste,
  );

  // 3. severe_decay_or_mold
  const sMold = sRep?.observations?.suspected_mold;
  const rMold = rRep?.observations?.suspected_mold;
  let moldSignal: BlacklistSignalState;
  if (
    sChk.severe_decay_or_mold === "present" ||
    rChk.severe_decay_or_mold === "present" ||
    sMold === "observed" ||
    rMold === "observed"
  ) {
    moldSignal = "present";
  } else if (
    sChk.severe_decay_or_mold === "suspected_or_unknown" ||
    rChk.severe_decay_or_mold === "suspected_or_unknown"
  ) {
    moldSignal = "suspected_or_unknown";
  } else if (
    (rChk.severe_decay_or_mold === "absent" || rMold === "not_observed") &&
    sMold !== "unknown" &&
    sMold !== "not_observable"
  ) {
    moldSignal = "absent";
  } else if (
    (sChk.severe_decay_or_mold === "absent" || sMold === "not_observed") &&
    rMold !== "unknown" &&
    rMold !== "not_observable"
  ) {
    moldSignal = "absent";
  } else {
    moldSignal = "suspected_or_unknown";
  }

  // 4. unseparated_sharps_or_hazardous_metal
  const sharpsSignal = boolPairToSignal(
    sRep?.risks?.sharps,
    rRep?.risks?.sharps,
    sChk.unseparated_sharps_or_hazardous_metal,
    rChk.unseparated_sharps_or_hazardous_metal,
  );

  // 5. hazardous_packaging
  const sPkg =
    sRep?.previousPlasticUse === "chemical"
      ? true
      : sRep?.risks?.unknown_chemical_container === true
        ? null
        : sRep?.risks?.unknown_chemical_container;
  const rPkg =
    rRep?.previousPlasticUse === "chemical"
      ? true
      : rRep?.risks?.unknown_chemical_container === true
        ? null
        : rRep?.risks?.unknown_chemical_container;
  let packagingSignal = boolPairToSignal(
    sPkg,
    rPkg,
    sChk.hazardous_packaging,
    rChk.hazardous_packaging,
  );
  if (
    input.category === "plastic" &&
    packagingSignal === "absent" &&
    sRep?.previousPlasticUse == null &&
    rRep?.previousPlasticUse == null
  ) {
    packagingSignal = "suspected_or_unknown";
  }

  // 6. illegal_goods
  const illegalSignal = boolPairToSignal(
    sRep?.risks?.prohibited_material,
    rRep?.risks?.prohibited_material,
    sChk.illegal_goods,
    rChk.illegal_goods,
  );

  return {
    hazardous_chemical_b3: chemicalSignal,
    medical_waste: medicalSignal,
    severe_decay_or_mold: moldSignal,
    unseparated_sharps_or_hazardous_metal: sharpsSignal,
    hazardous_packaging: packagingSignal,
    illegal_goods: illegalSignal,
  };
}

const NEGATION_PREFIX = /(?:bebas|tanpa|bukan|tidak|tak|non[-\s]?)\s+(?:mengandung\s+|ada\s+|bekas\s+)?$/i;

const HAZARD_KEYWORD_RULES: readonly {
  key: BlacklistKey;
  label: string;
  pattern: RegExp;
}[] = [
  {
    key: "hazardous_chemical_b3",
    label: "Bahan kimia berbahaya / B3",
    pattern:
      /\b(limbah\s+b3|bahan\s+b3|\bb3\b|tiner|thinner|pestisida|oli\s+bekas|asam\s+sulfat|merkuri|sianida|aki\s+bekas|zat\s+kimia\s+berbahaya|bahan\s+beracun)\b/gi,
  },
  {
    key: "medical_waste",
    label: "Limbah medis",
    pattern: /\b(limbah\s+medis|jarum\s+suntik|selang\s+infus|perban\s+medis|limbah\s+klinik|spuit)\b/gi,
  },
  {
    key: "severe_decay_or_mold",
    label: "Bahan busuk berat atau berjamur",
    pattern: /\b(busuk\s+berat|membusuk\s+berat|berjamur\s+berat|jamur\s+luas|berlendir\s+busuk)\b/gi,
  },
  {
    key: "unseparated_sharps_or_hazardous_metal",
    label: "Benda tajam atau logam berbahaya belum dipisah",
    pattern: /\b(pecahan\s+kaca|silet\s+bekas|paku\s+berkarat|serpihan\s+logam\s+tajam)\b/gi,
  },
  {
    key: "hazardous_packaging",
    label: "Bekas kemasan bahan berbahaya",
    pattern: /\b(bekas\s+pestisida|bekas\s+oli|bekas\s+tiner|jeriken\s+kimia|bekas\s+kemasan\s+b3|bekas\s+bahan\s+kimia)\b/gi,
  },
];

export type MaterialHazardTextInput = {
  name?: string;
  subtype?: string;
  description?: string;
  conditionNote?: string;
  origin?: string | null;
};

export function detectProhibitedHazardSignals(
  input?: MaterialHazardTextInput,
): { key: BlacklistKey; label: string; matchedTerm: string }[] {
  if (!input) return [];
  const combined = [input.name, input.subtype, input.description, input.conditionNote, input.origin]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" . ");
  if (!combined) return [];

  const found: { key: BlacklistKey; label: string; matchedTerm: string }[] = [];
  const seenKeys = new Set<BlacklistKey>();
  for (const rule of HAZARD_KEYWORD_RULES) {
    rule.pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = rule.pattern.exec(combined)) !== null) {
      const before = combined.slice(Math.max(0, match.index - 28), match.index);
      if (NEGATION_PREFIX.test(before)) continue;
      if (!seenKeys.has(rule.key)) {
        seenKeys.add(rule.key);
        found.push({ key: rule.key, label: rule.label, matchedTerm: match[0] });
      }
      break;
    }
  }
  return found;
}

export function evaluateRevisedPolicyOverlay(input: {
  category: SellerCategory;
  city: string;
  pickupAddress: string;
  declaredFreeOfProhibitedMaterials: boolean;
  generatedAt: number | null;
  materialText?: MaterialHazardTextInput;
  sellerReport?: MaterialReport;
  reviewerReport?: ReviewerReportRecord;
  sellerBlacklistChecklist?: RevisedBlacklistChecklist;
  reviewerBlacklistChecklist?: RevisedBlacklistChecklist;
  intelligence: MaterialIntelligenceResult;
}): PolicyOverlayResult {
  const signals = deriveChecklistSignals(input);
  const blockedReasons: string[] = [];
  const reviewReasons: string[] = [];

  for (const hit of detectProhibitedHazardSignals(input.materialText)) {
    blockedReasons.push(
      `Terindikasi bahan berbahaya (${hit.label}) dari keterangan "${hit.matchedTerm}".`,
    );
  }

  if (input.intelligence.sellerCorrected === true && !input.reviewerReport) {
    const aiCat =
      input.intelligence.classification && input.intelligence.classification.status !== "error"
        ? categoryNames[input.intelligence.classification.predictedCategory]
        : "saran AI";
    reviewReasons.push(
      `Penjual mengubah kategori dari autofill AI (${aiCat} menjadi ${categoryNames[input.category]}); wajib dicek ulang oleh admin sebelum disetujui.`,
    );
  }

  if (input.intelligence.classification) {
    const cls = input.intelligence.classification;
    const visualSafety = cls.visualSafetySummary;
    if (visualSafety?.verdict === "hazardous_b3") {
      if (visualSafety.reasons.length > 0) {
        for (const reason of visualSafety.reasons) {
          blockedReasons.push(`Deteksi visual AI (B3 / Berbahaya): ${reason}`);
        }
      } else {
        blockedReasons.push("Deteksi visual AI mengindikasikan bahan berbahaya / B3 pada foto.");
      }
    }

    const clsDecision = assessClassification(cls);
    if (clsDecision.status === "needs_review") {
      if (clsDecision.reason === "hazardous_photo") {
        // Already recorded as a hard block above.
      } else if (clsDecision.reason === "inconsistent_photos") {
        if (!input.reviewerReport) {
          const cats =
            cls.status !== "error"
              ? (cls.disagreedCategories ?? []).map((cat) => categoryNames[cat]).join(", ")
              : "";
          reviewReasons.push(
            `Prediksi AI antar foto tidak konsisten${cats ? ` (${cats})` : ""}; admin wajib memeriksa seluruh galeri foto dan menyimpan observasi reviewer.`,
          );
        }
      } else if (clsDecision.reason === "uncertain_photo") {
        if (!input.reviewerReport) {
          if (visualSafety?.verdict === "uncertain_or_unsupported" && visualSafety.reasons.length > 0) {
            for (const reason of visualSafety.reasons) {
              reviewReasons.push(`Skrining visual AI: ${reason}`);
            }
          } else {
            const idxs =
              cls.status !== "error"
                ? (cls.uncertainPhotoIndices ?? []).map((idx) => `Foto ${idx + 1}`).join(", ")
                : "";
            reviewReasons.push(
              `Ada foto yang tidak terdeteksi yakin oleh AI${idxs ? ` (${idxs})` : ""}; wajib evaluasi manual oleh admin.`,
            );
          }
        }
      } else if (clsDecision.reason === "partial_photo_error") {
        if (!input.reviewerReport) {
          reviewReasons.push(
            "Sebagian foto gagal dianalisis AI; admin wajib memeriksa seluruh galeri foto secara manual.",
          );
        }
      } else if (!input.reviewerReport) {
        reviewReasons.push(
          "Foto belum terdeteksi pasti oleh AI; kategori dan keamanan bahan wajib dievaluasi manual oleh admin.",
        );
      }
    }
  }
  const rulesetDiffNotes: string[] = [];

  for (const item of REVISED_BLACKLIST_ITEMS) {
    const state = signals[item.key];
    if (state === "present") {
      blockedReasons.push(`Daftar hitam revisi terkonfirmasi: ${item.title} (${item.examples}).`);
    } else if (state === "suspected_or_unknown") {
      reviewReasons.push(`Daftar hitam belum pasti / perlu tinjauan: ${item.title}.`);
    }
  }

  if (input.intelligence.safety.status === "blocked") {
    for (const trigger of input.intelligence.safety.triggers) {
      if (trigger.status === "blocked") {
        blockedReasons.push(trigger.message);
      }
    }
  }

  // Report explicit ruleset differences vs Phase 8
  if (
    signals.severe_decay_or_mold === "present" &&
    input.intelligence.suitability?.intendedUse === "composting" &&
    input.intelligence.suitability.score !== null &&
    input.intelligence.suitability.score >= 75
  ) {
    rulesetDiffNotes.push(
      `Selisih Phase 8 vs Revisi: Phase 8 memberi skor kompos ${input.intelligence.suitability.score}/100, tetapi daftar hitam dokumen revisi memblokir bahan busuk berat atau berjamur.`,
    );
  }
  if (
    (input.sellerReport?.previousPlasticUse === "chemical" ||
      input.reviewerReport?.report.previousPlasticUse === "chemical") &&
    input.intelligence.safety.status !== "blocked"
  ) {
    rulesetDiffNotes.push(
      "Selisih Phase 8 vs Revisi: Phase 8 menandai plastik eks bahan kimia sebagai needs_review, sedangkan daftar hitam revisi memblokir bekas kemasan bahan berbahaya.",
    );
  }

  if (!input.declaredFreeOfProhibitedMaterials) {
    reviewReasons.push("Deklarasi wajib bebas bahan terlarang belum disetujui penjual.");
  }
  if (input.generatedAt === null) {
    reviewReasons.push("Tanggal dan jam bahan dihasilkan belum diisi.");
  }

  const hasLocality = Boolean(input.city.trim() && input.pickupAddress.trim());
  if (!hasLocality) {
    reviewReasons.push("Bukti kota dan lokasi pickup penjual belum lengkap untuk mengonfirmasi pengiriman lokal.");
  }

  if (input.intelligence.conflicts.length > 0) {
    reviewReasons.push(
      `Konflik laporan penjual vs reviewer pada: ${input.intelligence.conflicts.join(", ")}.`,
    );
  }
  if (input.intelligence.safety.status === "needs_review") {
    for (const trigger of input.intelligence.safety.triggers) {
      if (trigger.status === "needs_review") {
        reviewReasons.push(trigger.message);
      }
    }
  }

  if (blockedReasons.length > 0) {
    return {
      version: MOCK_REVISED_POLICY_CONFIG.policyVersion,
      isSimulatedOverlay: true,
      status: "blocked",
      characteristics: "prohibited",
      autoExpiryMs: null,
      autoExpiryLabel: "Tidak berlaku (diblokir kebijakan bahan terlarang)",
      allowedDeliveryMethods: [],
      deliveryPolicyReason: "Pengiriman dan checkout dilarang karena terindikasi bahan terlarang.",
      blockedReasons: [...new Set(blockedReasons)],
      reviewReasons: [...new Set(reviewReasons)],
      rulesetDiffNotes,
    };
  }

  const effectiveMoisture = input.reviewerReport?.report.moisture ?? input.sellerReport?.moisture ?? null;
  let characteristics: MaterialCharacteristics;
  let autoExpiryMs: number | null;
  let autoExpiryLabel: string;
  let allowedDeliveryMethods: DeliveryMethod[];
  let deliveryPolicyReason: string;

  if (
    input.category === "unknown" ||
    effectiveMoisture === null ||
    input.intelligence.conflicts.length > 0
  ) {
    characteristics = "unknown";
    autoExpiryMs = null;
    autoExpiryLabel = "Belum ditetapkan (menunggu kejelasan kategori & kondisi bukti)";
    allowedDeliveryMethods = [];
    deliveryPolicyReason =
      "Opsi pengiriman belum ditetapkan karena karakteristik/kategori atau kelembapan masih belum diketahui.";
    reviewReasons.push("Karakteristik material belum diketahui sehingga wajib peninjauan manual.");
  } else if (input.category === "organic") {
    characteristics = "perishable";
    autoExpiryMs = MOCK_REVISED_POLICY_CONFIG.perishableDurationMs;
    autoExpiryLabel = "24 jam sejak upload pertama (asumsi demo; usulan dokumen 24–48 jam)";
    allowedDeliveryMethods = hasLocality ? ["pickup", "instant_local", "same_day_local"] : [];
    deliveryPolicyReason = hasLocality
      ? `Bahan cepat rusak hanya mendukung pickup atau kurir instan/same-day satu kota (${input.city}, radius usulan ~${MOCK_REVISED_POLICY_CONFIG.perishableMaxRadiusKm} km). Bukan untuk konsumsi.`
      : "Bukti kota/pickup belum lengkap sehingga metode pengiriman belum tersedia.";
  } else if (effectiveMoisture === "wet") {
    characteristics = "unknown";
    autoExpiryMs = null;
    autoExpiryLabel = "Belum ditetapkan (kondisi basah pada material non-organik memerlukan review)";
    allowedDeliveryMethods = [];
    deliveryPolicyReason = "Material dilaporkan basah; perlu pemeriksaan manual sebelum pengiriman diaktifkan.";
    reviewReasons.push("Kelembapan basah pada kategori non-organik memerlukan tinjauan manual.");
  } else {
    characteristics = "dry_durable";
    autoExpiryMs = MOCK_REVISED_POLICY_CONFIG.dryDurableDurationMs;
    autoExpiryLabel = "7 hari sejak upload pertama (asumsi demo; usulan dokumen 7–14 hari)";
    allowedDeliveryMethods = hasLocality ? ["pickup", "local_courier"] : [];
    deliveryPolicyReason = hasLocality
      ? `Bahan kering/tahan lama mendukung pickup atau kurir lokal satu kota (${input.city}).`
      : "Bukti kota/pickup belum lengkap sehingga metode pengiriman belum tersedia.";
  }

  const dedupedReview = [...new Set(reviewReasons)];
  return {
    version: MOCK_REVISED_POLICY_CONFIG.policyVersion,
    isSimulatedOverlay: true,
    status: dedupedReview.length > 0 || characteristics === "unknown" ? "needs_review" : "eligible",
    characteristics,
    autoExpiryMs,
    autoExpiryLabel,
    allowedDeliveryMethods,
    deliveryPolicyReason,
    blockedReasons: [],
    reviewReasons: dedupedReview,
    rulesetDiffNotes,
  };
}

export type AdminSafetyVerdict = {
  level: "danger" | "warning" | "success";
  badgeLabel: string;
  headline: string;
  summary: string;
  reasons: string[];
};

export function evaluateAdminSafetyVerdict(
  item: MaterialVM,
  nowMs: number,
): AdminSafetyVerdict {
  const blocked =
    item.intelligence.safety.status === "blocked" || item.policyOverlay.status === "blocked";
  if (blocked) {
    const reasons = [
      ...item.policyOverlay.blockedReasons,
      ...item.intelligence.safety.triggers
        .filter((t) => t.status === "blocked")
        .map((t) => t.message),
    ];
    return {
      level: "danger",
      badgeLabel: "Berbahaya / B3 (Diblokir)",
      headline: "Merah: Terindikasi Berbahaya / B3 (Diblokir)",
      summary:
        "Material terindikasi mengandung B3 atau masuk daftar larangan dan tidak boleh dipublikasikan.",
      reasons: [...new Set(reasons)],
    };
  }

  const expiredNow =
    item.status === "expired" ||
    (item.expiresAt !== null && item.expiresAt <= nowMs);
  if (expiredNow) {
    return {
      level: "warning",
      badgeLabel: "Kedaluwarsa (Wajib Tinjau)",
      headline: "Kuning: Masa Tayang Habis Sebelum Review",
      summary:
        "Masa aktif otomatis telah berakhir sebelum persetujuan selesai. Tolak atau minta unggah ulang.",
      reasons: ["Masa tayang otomatis telah berakhir."],
    };
  }

  const cls = item.analysis;
  const clsDecision = cls ? assessClassification(cls) : null;
  const aiUndetectedOrUncertain =
    !item.reviewerReport &&
    clsDecision !== null &&
    clsDecision.status === "needs_review";
  const sellerEditedFromAi = !item.reviewerReport && item.sellerCorrected === true;

  const needsReview =
    item.intelligence.manualReviewRequired ||
    item.intelligence.safety.status === "needs_review" ||
    item.policyOverlay.status !== "eligible" ||
    item.characteristics === "unknown" ||
    !item.declaredFreeOfProhibitedMaterials ||
    item.generatedAt === null;

  if (needsReview) {
    const reasons = [
      ...item.policyOverlay.reviewReasons,
      ...item.intelligence.missingInformation.map((m) => m.message),
    ];
    return {
      level: "warning",
      badgeLabel: aiUndetectedOrUncertain
        ? "Tidak Terdeteksi / Wajib Evaluasi Manual"
        : sellerEditedFromAi
          ? "Diedit dari AI / Cek Ulang Admin"
          : "Wajib Evaluasi Manual",
      headline: aiUndetectedOrUncertain
        ? "Kuning: Tidak Terdeteksi Pasti, Wajib Evaluasi Manual"
        : sellerEditedFromAi
          ? "Kuning: Kategori Diedit Penjual dari Autofill AI, Wajib Cek Ulang"
          : "Kuning: Wajib Evaluasi Manual Sebelum Persetujuan",
      summary: aiUndetectedOrUncertain
        ? "Ada foto yang tidak terdeteksi yakin atau tidak konsisten pada AI. Periksa seluruh galeri foto secara manual dan simpan observasi reviewer."
        : sellerEditedFromAi
          ? "Penjual mengubah tipe/kategori dari hasil autofill AI. Periksa kecocokan foto dan simpan observasi reviewer atau minta perbaikan ke penjual."
          : "Masih ada bukti keselamatan, deklarasi, waktu produksi, atau konflik observasi yang harus diperiksa manual oleh admin.",
      reasons: [...new Set(reasons)],
    };
  }

  return {
    level: "success",
    badgeLabel: "Aman",
    headline: "Hijau: Aman (Lolos Pemeriksaan Awal)",
    summary:
      "Tidak ada indikasi B3 atau daftar larangan, foto konsisten, dan bukti keselamatan lengkap. Siap disetujui admin.",
    reasons: [],
  };
}

export function unitToKgFactor(unit: string): number | null {
  const normalized = unit.trim().toLowerCase();
  if (normalized === "kg" || normalized === "kilogram" || normalized === "kgs") return 1;
  if (normalized === "g" || normalized === "gr" || normalized === "gram") return 0.001;
  return null;
}

export function computeImpactSummary(input: {
  orders: readonly OrderVM[];
  mode: "simulated" | "real";
  period: ImpactPeriod;
  nowMs: number;
  sellerId?: string;
}): ImpactSummary {
  const periodStart =
    input.period === "7d"
      ? input.nowMs - 7 * DAY_MS
      : input.period === "30d"
        ? input.nowMs - 30 * DAY_MS
        : null;

  const uniqueCompleted = new Map<string, OrderVM>();
  for (const order of input.orders) {
    if (order.status !== "completed") continue;
    if (input.sellerId && order.sellerId !== input.sellerId) continue;
    if (periodStart !== null && order.updatedAt < periodStart) continue;
    if (!uniqueCompleted.has(order.id)) {
      uniqueCompleted.set(order.id, order);
    }
  }

  let totalKg = 0;
  let ordersWithKnownWeight = 0;
  let itemsWithUnknownWeight = 0;
  let totalMaterialRevenue = 0;

  for (const order of uniqueCompleted.values()) {
    totalMaterialRevenue += order.subtotal;
    let orderHasKnownWeight = false;
    for (const item of order.items) {
      const factor = unitToKgFactor(item.unit);
      if (factor === null) {
        itemsWithUnknownWeight += 1;
      } else {
        totalKg += item.quantity * factor;
        orderHasKnownWeight = true;
      }
    }
    if (orderHasKnownWeight) ordersWithKnownWeight += 1;
  }

  const completedOrderCount = uniqueCompleted.size;
  return {
    completedOrderCount,
    transferredKnownWeightKg:
      ordersWithKnownWeight > 0 ? Math.round(totalKg * 1000) / 1000 : null,
    ordersWithKnownWeight,
    itemsWithUnknownWeight,
    estimatedSellerRevenueIdr: completedOrderCount > 0 ? totalMaterialRevenue : 0,
    mode: input.mode,
    period: input.period,
    periodStart,
    periodEnd: input.nowMs,
  };
}
