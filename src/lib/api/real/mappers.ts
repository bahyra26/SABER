import {
  assessMaterialIntelligence,
  materialFromReports,
  type MaterialReport,
  type RecordedMaterialReport,
} from "../../ai";
import { categoryPlaceholderImages } from "../../utils/placeholders";
import { evaluateRevisedPolicyOverlay } from "../../policy/mock-revised-policy";
import type { MaterialCategory, SellerCategory } from "../../materials";
import type {
  MaterialDraftInput,
  MaterialFilters,
  UpcyclingPreferencesInput,
} from "../contracts";
import type {
  BuyerType,
  CartItemVM,
  CartVM,
  Category,
  DeliveryMethod,
  ListingStatus,
  MaterialVM,
  OrderStatus,
  OrderTimelineEvent,
  OrderVM,
  Page,
  PaymentMethodVM,
  PaymentStatus,
  RevisedBlacklistChecklist,
  Role,
  SellerApprovalStatus,
  UserVM,
} from "../../../types/domain";
import { rememberListingStoragePhotos } from "./client";

export type SaberCategoryConvex = "organik" | "kain" | "kayu" | "kardus" | "plastik";
export type ConvexListingStatus =
  | "draf"
  | "menunggu_analisis"
  | "menunggu_verifikasi"
  | "terbit"
  | "perlu_revisi"
  | "ditolak"
  | "habis"
  | "kedaluwarsa"
  | "ditarik";
export type ConvexOrderStatus =
  | "dibuat"
  | "dibayar"
  | "disiapkan"
  | "siap"
  | "selesai"
  | "dibatalkan"
  | "kedaluwarsa_bayar";
export type ConvexDeliveryMethod = "pickup" | "kurir_lokal" | "ekspedisi_antarkota";
export type ConvexBlacklistSignal = "tidak_ada" | "diduga_atau_belum_jelas" | "ada";

export type ConvexUserPublic = {
  _id: string;
  name: string;
  email: string;
  role: Role;
  status: "active" | "suspended";
  province: string;
  city: string;
  district?: string;
  lat?: number;
  lng?: number;
  whatsapp: string;
  avatarUrl?: string;
  onboarded: boolean;
  emailVerified: boolean;
  emailVerifiedAt: number | null;
  buyerType?: BuyerType;
  address?: string;
  businessName?: string;
  buyerInterests?: SaberCategoryConvex[];
  isDemoAccount?: boolean;
  createdAt?: number;
};

export type ConvexSellerProfile = {
  _id: string;
  userId: string;
  businessName: string;
  businessType: string;
  picName: string;
  province: string;
  city: string;
  district?: string;
  lat?: number;
  lng?: number;
  pickupAddress: string;
  operationalHours: string;
  description?: string;
  verifiedBadge: boolean;
  verificationStatus?: "menunggu_verifikasi" | "disetujui" | "ditolak";
  verificationNote?: string;
  reviewedAt?: number;
} | null;

export const PAYMENT_METHODS: PaymentMethodVM[] = [
  {
    id: "demo-qris",
    label: "Simulasi QRIS / Transfer Demo SABER",
    description:
      "Pembayaran simulasi tanpa memotong saldo nyata. Alamat pickup dan kontak penjual terbuka otomatis setelah konfirmasi.",
    isDemoSimulation: true,
  },
  {
    id: "demo-va",
    label: "Simulasi Virtual Account Demo",
    description:
      "Simulasi verifikasi pembayaran instan untuk pengujian alur transaksi SABER.",
    isDemoSimulation: true,
  },
];

export function frontendToConvexCategory(category: SellerCategory): SaberCategoryConvex {
  switch (category) {
    case "organic":
      return "organik";
    case "textile":
      return "kain";
    case "wood":
      return "kayu";
    case "paper":
      return "kardus";
    case "plastic":
      return "plastik";
    default:
      return "kain";
  }
}

export function convexToFrontendCategory(category: SaberCategoryConvex): MaterialCategory {
  switch (category) {
    case "organik":
      return "organic";
    case "kain":
      return "textile";
    case "kayu":
      return "wood";
    case "kardus":
      return "paper";
    case "plastik":
      return "plastic";
  }
}

export function convexToFrontendListingStatus(status: ConvexListingStatus): ListingStatus {
  switch (status) {
    case "draf":
      return "draft";
    case "menunggu_analisis":
    case "menunggu_verifikasi":
      return "pending_review";
    case "perlu_revisi":
      return "revision_required";
    case "terbit":
      return "published";
    case "ditolak":
      return "rejected";
    case "habis":
      return "sold_out";
    case "kedaluwarsa":
      return "expired";
    case "ditarik":
      return "inactive";
  }
}

export function frontendToConvexListingStatus(
  status?: ListingStatus | "all",
): ConvexListingStatus | undefined {
  if (!status || status === "all") return undefined;
  switch (status) {
    case "draft":
      return "draf";
    case "pending_review":
      return "menunggu_verifikasi";
    case "revision_required":
      return "perlu_revisi";
    case "published":
      return "terbit";
    case "rejected":
      return "ditolak";
    case "sold_out":
      return "habis";
    case "expired":
      return "kedaluwarsa";
    case "inactive":
      return "ditarik";
  }
}

export function convexToFrontendDeliveryMethod(method: ConvexDeliveryMethod): DeliveryMethod {
  switch (method) {
    case "pickup":
      return "pickup";
    case "kurir_lokal":
      return "local_courier";
    case "ekspedisi_antarkota":
      return "intercity_expedition";
  }
}

export function frontendToConvexDeliveryMethod(method: DeliveryMethod): ConvexDeliveryMethod {
  switch (method) {
    case "pickup":
      return "pickup";
    case "intercity_expedition":
      return "ekspedisi_antarkota";
    case "local_courier":
    case "instant_local":
    case "same_day_local":
      return "kurir_lokal";
  }
}

export function convexToFrontendOrderStatus(
  status: ConvexOrderStatus,
  cancelledBy?: "buyer" | "seller" | "system",
): OrderStatus {
  switch (status) {
    case "dibuat":
      return "pending_payment";
    case "dibayar":
      return "paid";
    case "disiapkan":
      return "preparing";
    case "siap":
      return "handed_over";
    case "selesai":
      return "completed";
    case "dibatalkan":
      return cancelledBy === "seller" ? "rejected" : "cancelled";
    case "kedaluwarsa_bayar":
      return "cancelled";
  }
}

export function frontendToConvexOrderStatus(
  status?: OrderStatus | "all",
): ConvexOrderStatus | undefined {
  if (!status || status === "all") return undefined;
  switch (status) {
    case "pending_payment":
      return "dibuat";
    case "paid":
      return "dibayar";
    case "accepted":
    case "preparing":
      return "disiapkan";
    case "ready":
    case "handed_over":
      return "siap";
    case "completed":
      return "selesai";
    case "cancelled":
    case "rejected":
      return "dibatalkan";
  }
}

function convexToFrontendPaymentStatus(
  status: ConvexOrderStatus,
  paidAt?: number,
): PaymentStatus {
  switch (status) {
    case "dibuat":
      return "pending";
    case "dibayar":
    case "disiapkan":
    case "siap":
    case "selesai":
      return "paid";
    case "kedaluwarsa_bayar":
      return "expired";
    case "dibatalkan":
      return paidAt ? "refunded" : "failed";
  }
}

const CITY_PROVINCE_RULES: readonly [readonly string[], string][] = [
  [["surabaya", "malang", "sidoarjo", "gresik", "mojokerto", "pasuruan", "probolinggo", "kediri", "blitar", "madiun", "jember", "banyuwangi", "batu", "lamongan", "tuban", "bojonegoro", "jombang", "tulungagung"], "Jawa Timur"],
  [["semarang", "solo", "surakarta", "jepara", "magelang", "pekalongan", "tegal", "salatiga", "purwokerto", "banyumas", "cilacap", "kudus", "pati", "klaten", "boyolali", "sragen", "karanganyar", "sukoharjo", "kebumen", "wonosobo"], "Jawa Tengah"],
  [["yogyakarta", "jogja", "sleman", "bantul", "kulon progo", "gunungkidul"], "DI Yogyakarta"],
  [["bandung", "bekasi", "bogor", "depok", "cirebon", "cimahi", "sukabumi", "tasikmalaya", "garut", "karawang", "purwakarta", "subang", "indramayu", "sumedang", "majalengka", "kuningan", "banjar"], "Jawa Barat"],
  [["jakarta"], "DKI Jakarta"],
  [["tangerang", "serang", "cilegon", "lebak", "pandeglang"], "Banten"],
  [["denpasar", "badung", "gianyar", "tabanan", "buleleng", "singaraja", "klungkung", "karangasem"], "Bali"],
  [["mataram", "lombok", "bima", "sumbawa"], "Nusa Tenggara Barat"],
  [["kupang", "flores", "ende", "maumere", "labuan bajo"], "Nusa Tenggara Timur"],
  [["banda aceh", "lhokseumawe", "langsa", "sabang"], "Aceh"],
  [["medan", "binjai", "pematangsiantar", "deli serdang", "tebing tinggi", "tanjungbalai", "padangsidimpuan"], "Sumatera Utara"],
  [["padang", "bukittinggi", "payakumbuh", "solok", "pariaman"], "Sumatera Barat"],
  [["pekanbaru", "dumai", "siak", "kampar"], "Riau"],
  [["batam", "tanjungpinang", "bintan", "karimun"], "Kepulauan Riau"],
  [["jambi", "sungai penuh"], "Jambi"],
  [["palembang", "lubuklinggau", "prabumulih", "pagar alam"], "Sumatera Selatan"],
  [["pangkalpinang", "belitung", "bangka"], "Kepulauan Bangka Belitung"],
  [["bengkulu"], "Bengkulu"],
  [["bandar lampung", "metro", "lampung"], "Lampung"],
  [["pontianak", "singkawang", "ketapang"], "Kalimantan Barat"],
  [["palangkaraya", "palangka raya", "sampit"], "Kalimantan Tengah"],
  [["banjarmasin", "banjarbaru", "martapura"], "Kalimantan Selatan"],
  [["balikpapan", "samarinda", "bontang", "kutai"], "Kalimantan Timur"],
  [["tarakan", "tanjung selor"], "Kalimantan Utara"],
  [["manado", "bitung", "tomohon", "kotamobagu"], "Sulawesi Utara"],
  [["gorontalo"], "Gorontalo"],
  [["palu", "luwuk", "poso"], "Sulawesi Tengah"],
  [["mamuju", "majene"], "Sulawesi Barat"],
  [["makassar", "parepare", "palopo", "gowa", "maros"], "Sulawesi Selatan"],
  [["kendari", "baubau"], "Sulawesi Tenggara"],
  [["ambon", "tual"], "Maluku"],
  [["ternate", "tidore"], "Maluku Utara"],
  [["jayapura", "merauke", "timika", "biak"], "Papua"],
  [["sorong", "manokwari"], "Papua Barat"],
];

export function inferProvinceFromCity(city?: string): string {
  const normalized = (city ?? "").trim().toLowerCase();
  if (!normalized) return "";
  for (const [keywords, province] of CITY_PROVINCE_RULES) {
    if (keywords.some((kw) => normalized.includes(kw))) {
      return province;
    }
  }
  return "";
}

export function mapFrontendBlacklistToConvex(checklist?: RevisedBlacklistChecklist) {
  if (!checklist) return undefined;
  const mapVal = (
    v?: "absent" | "present" | "suspected_or_unknown",
  ): ConvexBlacklistSignal | undefined => {
    if (!v) return undefined;
    if (v === "absent") return "tidak_ada";
    if (v === "present") return "ada";
    return "diduga_atau_belum_jelas";
  };
  return {
    kemasan_b3: mapVal(checklist.hazardous_chemical_b3),
    limbah_medis: mapVal(checklist.medical_waste),
    pembusukan_atau_jamur_berat: mapVal(checklist.severe_decay_or_mold),
    benda_tajam_atau_logam: mapVal(checklist.unseparated_sharps_or_hazardous_metal),
    bekas_kemasan_berbahaya: mapVal(checklist.hazardous_packaging),
    barang_ilegal: mapVal(checklist.illegal_goods),
  };
}

function mapConvexBlacklistToFrontend(checklist?: {
  kemasan_b3?: ConvexBlacklistSignal;
  limbah_medis?: ConvexBlacklistSignal;
  pembusukan_atau_jamur_berat?: ConvexBlacklistSignal;
  benda_tajam_atau_logam?: ConvexBlacklistSignal;
  bekas_kemasan_berbahaya?: ConvexBlacklistSignal;
  barang_ilegal?: ConvexBlacklistSignal;
}): RevisedBlacklistChecklist | undefined {
  if (!checklist) return undefined;
  const mapVal = (
    v?: ConvexBlacklistSignal,
  ): "absent" | "present" | "suspected_or_unknown" | undefined => {
    if (!v) return undefined;
    if (v === "tidak_ada") return "absent";
    if (v === "ada") return "present";
    return "suspected_or_unknown";
  };
  return {
    hazardous_chemical_b3: mapVal(checklist.kemasan_b3),
    medical_waste: mapVal(checklist.limbah_medis),
    severe_decay_or_mold: mapVal(checklist.pembusukan_atau_jamur_berat),
    unseparated_sharps_or_hazardous_metal: mapVal(checklist.benda_tajam_atau_logam),
    hazardous_packaging: mapVal(checklist.bekas_kemasan_berbahaya),
    illegal_goods: mapVal(checklist.barang_ilegal),
  };
}

export function mapConvexSellerApprovalStatus(
  status?: "menunggu_verifikasi" | "disetujui" | "ditolak",
  verifiedBadge?: boolean,
  hasProfile?: boolean,
): SellerApprovalStatus {
  if (!hasProfile) return "none";
  if (status === "disetujui") return "approved";
  if (status === "ditolak") return "rejected";
  if (status === "menunggu_verifikasi") return "pending";
  return verifiedBadge ? "approved" : "pending";
}

export function mapConvexUserToVM(
  user: ConvexUserPublic,
  sellerProfile?: ConvexSellerProfile,
): UserVM {
  const interests = (user.buyerInterests ?? []).map(convexToFrontendCategory);
  const sellerApprovalStatus = mapConvexSellerApprovalStatus(
    sellerProfile?.verificationStatus,
    sellerProfile?.verifiedBadge,
    Boolean(sellerProfile),
  );
  const sellerConfigured = Boolean(
    user.role === "seller" &&
      sellerProfile &&
      sellerProfile.businessName &&
      sellerApprovalStatus === "approved",
  );
  const buyerCompleted =
    user.role === "admin"
      ? true
      : Boolean(user.onboarded || (user.city && user.whatsapp));

  return {
    id: user._id,
    role: user.role,
    name: user.name,
    email: user.email,
    emailVerified: Boolean(user.emailVerified),
    emailVerifiedAt: user.emailVerifiedAt ?? null,
    phone: user.whatsapp || undefined,
    avatarUrl: user.avatarUrl || undefined,
    profileCompleted: user.role === "seller" ? sellerConfigured : buyerCompleted,
    buyerProfileCompleted: buyerCompleted,
    sellerProfileCompleted: sellerConfigured,
    sellerApprovalStatus,
    sellerVerificationNote: sellerProfile?.verificationNote || undefined,
    status: user.status,
    buyerType: user.buyerType ?? "individu",
    businessName: sellerProfile?.businessName ?? user.businessName ?? undefined,
    businessType: sellerProfile?.businessType ?? undefined,
    picName: sellerProfile?.picName ?? user.name,
    province: sellerProfile?.province ?? (user.province || undefined),
    city: sellerProfile?.city ?? (user.city || undefined),
    district: sellerProfile?.district ?? user.district ?? undefined,
    lat: sellerProfile?.lat ?? user.lat ?? undefined,
    lng: sellerProfile?.lng ?? user.lng ?? undefined,
    address: user.address ?? sellerProfile?.pickupAddress ?? undefined,
    pickupLocation: sellerProfile?.pickupAddress ?? undefined,
    operationalHours: sellerProfile?.operationalHours ?? undefined,
    description: sellerProfile?.description ?? undefined,
    materialInterests: interests,
  };
}

export function mapConvexListingToMaterialVM(row: {
  _id: string;
  sellerId?: string;
  seller?: {
    sellerId: string;
    businessName: string;
    operationalHours?: string;
    city?: string;
  };
  title: string;
  description?: string;
  category: SaberCategoryConvex;
  jenisBahan?: string;
  condition?: string;
  cleanliness?: string;
  conditionNote?: string | null;
  quantity: number;
  stock?: number;
  unit: string;
  minOrder?: number;
  pricePerUnit: number;
  city: string;
  pickupAddress?: string;
  availableHours?: string | null;
  intendedUse?: string | null;
  photoUrls?: string[];
  resolvedPhotoUrls?: string[];
  resolvedPhotos?: Array<{ url: string; storageId?: string }>;
  photoUrl?: string | null;
  generatedAt?: number | null;
  deliveryMethods?: ConvexDeliveryMethod[];
  status?: ConvexListingStatus;
  expiresAt?: number | null;
  publishedAt?: number | null;
  createdAt?: number;
  updatedAt?: number;
  declaredFreeOfProhibited?: boolean;
  declarationPolicyVersion?: string;
  blacklistChecklist?: {
    kemasan_b3?: ConvexBlacklistSignal;
    limbah_medis?: ConvexBlacklistSignal;
    pembusukan_atau_jamur_berat?: ConvexBlacklistSignal;
    benda_tajam_atau_logam?: ConvexBlacklistSignal;
    bekas_kemasan_berbahaya?: ConvexBlacklistSignal;
    barang_ilegal?: ConvexBlacklistSignal;
  };
  rejectionReason?: string;
  revisionNotes?: string;
  reviewNotes?: string;
  reviewerObservation?: MaterialReport;
  soldCount?: number;
  averageRating?: number | null;
  reviewCount?: number;
  safetyDecision?: "lolos_awal" | "tinjau_prioritas" | "diblokir";
  flags?: string[];
  liveSafety?: {
    decision: "lolos_awal" | "tinjau_prioritas" | "diblokir";
    flags: string[];
    reasons: string[];
  };
  clientOnnxAnalysis?: {
    modelVersion: string;
    status: "completed" | "needs_review" | "error";
    predictedCategory?: MaterialCategory;
    confidence?: number;
    scores?: { category: MaterialCategory; confidence: number }[];
    provider?: "webgpu" | "wasm" | "gemini";
    inferenceMs?: number;
    analyzedAt: number;
  };
  sellerCorrectedAi?: boolean;
  purchasable?: boolean;
}): MaterialVM {
  rememberListingStoragePhotos(row.resolvedPhotos);
  const now = Date.now();
  const category = convexToFrontendCategory(row.category);
  const createdAt = row.createdAt ?? now;
  const updatedAt = row.updatedAt ?? createdAt;
  const stockValue = row.stock ?? row.quantity;
  const status = convexToFrontendListingStatus(row.status ?? "terbit");

  const sellerBlacklistChecklist = mapConvexBlacklistToFrontend(row.blacklistChecklist);
  const provenance = {
    source: "seller" as const,
    reportId: row._id,
    reportedAt: new Date(createdAt).toISOString(),
  };
  const reviewerReport = row.reviewerObservation
    ? {
        report: row.reviewerObservation,
        actorId: "admin",
        actorName: "Admin SABER",
        recordedAt: updatedAt,
        notes: row.reviewNotes,
      }
    : undefined;
  const recordedReports: RecordedMaterialReport[] = reviewerReport
    ? [
        {
          report: reviewerReport.report,
          provenance: {
            source: "human_review",
            reviewId: `${row._id}-review`,
            reviewerId: reviewerReport.actorId,
            reviewedAt: new Date(reviewerReport.recordedAt).toISOString(),
          },
        },
      ]
    : [];
  const baseIntelligence = assessMaterialIntelligence({
    material: materialFromReports(
      {
        materialCategory: category,
        materialName: row.jenisBahan || row.title,
        materialProvenance: provenance,
      },
      recordedReports,
    ),
    quantity: { value: Math.max(0.01, stockValue || row.quantity || 1), unit: row.unit || "kg" },
    ...(row.intendedUse ? { intendedUse: row.intendedUse } : {}),
  });

  const convexDecision = row.liveSafety?.decision ?? row.safetyDecision;
  const intelligence = convexDecision
    ? {
        ...baseIntelligence,
        manualReviewRequired: convexDecision !== "lolos_awal",
        safety: {
          ...baseIntelligence.safety,
          status:
            convexDecision === "diblokir"
              ? ("blocked" as const)
              : convexDecision === "tinjau_prioritas"
                ? ("needs_review" as const)
                : ("no_known_policy_trigger" as const),
          triggers:
            row.liveSafety?.reasons.length
              ? row.liveSafety.reasons.map((message, idx) => ({
                  rule: `convex_${row.liveSafety?.flags[idx] ?? idx}`,
                  status: convexDecision === "diblokir" ? ("blocked" as const) : ("needs_review" as const),
                  message,
                  evidence: [provenance],
                }))
              : baseIntelligence.safety.triggers,
        },
      }
    : baseIntelligence;

  const declared = row.declaredFreeOfProhibited ?? status === "published";
  const effectiveBlacklistChecklist: RevisedBlacklistChecklist | undefined =
    sellerBlacklistChecklist ??
    (status === "published" && declared
      ? {
          hazardous_chemical_b3: "absent",
          medical_waste: "absent",
          severe_decay_or_mold: "absent",
          unseparated_sharps_or_hazardous_metal: "absent",
          hazardous_packaging: "absent",
          illegal_goods: "absent",
        }
      : undefined);

  const policyOverlay = evaluateRevisedPolicyOverlay({
    category,
    city: row.city || "Surabaya",
    pickupAddress: row.pickupAddress || row.city || "Sesuai konfirmasi penjual",
    declaredFreeOfProhibitedMaterials: declared,
    generatedAt: row.generatedAt ?? null,
    sellerBlacklistChecklist: effectiveBlacklistChecklist,
    intelligence,
  });

  const resolvedCharacteristics =
    category === "organic"
      ? "perishable"
      : policyOverlay.characteristics === "unknown" &&
          (status === "published" || convexDecision === "lolos_awal")
        ? "dry_durable"
        : policyOverlay.characteristics;

  const images =
    row.resolvedPhotoUrls?.length
      ? row.resolvedPhotoUrls
      : row.photoUrls?.length
        ? row.photoUrls
        : row.photoUrl
          ? [row.photoUrl]
          : [categoryPlaceholderImages[category]];

  const deliveryMethods: DeliveryMethod[] = row.deliveryMethods?.length
    ? Array.from(new Set(row.deliveryMethods.map(convexToFrontendDeliveryMethod)))
    : ["pickup", "local_courier"];

  const notExpired = !row.expiresAt || row.expiresAt > now;
  const canPurchase =
    row.purchasable !== undefined
      ? row.purchasable
      : status === "published" && stockValue > 0 && notExpired;

  const mappedOverlayStatus =
    convexDecision === "diblokir"
      ? ("blocked" as const)
      : convexDecision === "lolos_awal" && declared
        ? ("eligible" as const)
        : status === "published" && declared && policyOverlay.status === "needs_review"
          ? ("eligible" as const)
          : policyOverlay.status;

  const mappedAnalysis = row.clientOnnxAnalysis
    ? row.clientOnnxAnalysis.status === "error"
      ? {
          modelVersion: row.clientOnnxAnalysis.modelVersion as "material-classifier-five-v2",
          status: "error" as const,
          code: "model_unavailable" as const,
          analyzedAt: row.clientOnnxAnalysis.analyzedAt,
        }
      : row.clientOnnxAnalysis.predictedCategory &&
          row.clientOnnxAnalysis.confidence !== undefined &&
          row.clientOnnxAnalysis.scores
        ? {
            modelVersion: row.clientOnnxAnalysis.modelVersion as "material-classifier-five-v2",
            status: row.clientOnnxAnalysis.status,
            predictedCategory: row.clientOnnxAnalysis.predictedCategory,
            confidence: row.clientOnnxAnalysis.confidence,
            scores: row.clientOnnxAnalysis.scores,
            provider:
              row.clientOnnxAnalysis.provider === "webgpu" ? ("webgpu" as const) : ("wasm" as const),
            inferenceMs: row.clientOnnxAnalysis.inferenceMs ?? 0,
            analyzedAt: row.clientOnnxAnalysis.analyzedAt,
          }
        : undefined
    : undefined;

  return {
    id: row._id,
    sellerId: row.seller?.sellerId ?? row.sellerId ?? "convex-seller",
    sellerName: row.seller?.businessName ?? "UMKM SABER",
    name: row.title,
    description: row.description ?? `${row.title} (${row.jenisBahan ?? category})`,
    category,
    subtype: row.jenisBahan,
    imageUrls: images,
    quantity: stockValue,
    unit: row.unit,
    pricePerUnit: row.pricePerUnit,
    minimumOrder: row.minOrder ?? 1,
    city: row.city,
    pickupAddress: row.pickupAddress ?? `Lokasi pickup di ${row.city} (terbuka setelah bayar)`,
    availableHours: row.availableHours || row.seller?.operationalHours || "Sesuai konfirmasi penjual",
    deliveryMethods,
    status,
    characteristics: resolvedCharacteristics,
    generatedAt: row.generatedAt ?? null,
    uploadedAt: row.publishedAt ?? createdAt,
    policyVersion: row.declarationPolicyVersion ?? policyOverlay.version,
    canPurchase,
    declaredFreeOfProhibitedMaterials: declared,
    declarationPolicyVersion: row.declarationPolicyVersion ?? policyOverlay.version,
    declaredAt: declared ? createdAt : null,
    sellerBlacklistChecklist: effectiveBlacklistChecklist,
    policyOverlay: {
      ...policyOverlay,
      characteristics: resolvedCharacteristics,
      status: mappedOverlayStatus,
    },
    expiresAt: row.expiresAt ?? null,
    createdAt,
    updatedAt,
    conditionNote:
      row.conditionNote ??
      [row.condition, row.cleanliness].filter(Boolean).join(", ") ??
      "Kondisi terverifikasi",
    analysis: mappedAnalysis,
    sellerCorrected: row.sellerCorrectedAi ?? null,
    reviewerReport,
    adminNote: row.reviewNotes ?? row.revisionNotes,
    rejectionReason: row.rejectionReason,
    approvedPolicyVersion: status === "published" ? policyOverlay.version : undefined,
    intendedUse: row.intendedUse ?? undefined,
    soldCount: row.soldCount,
    averageRating: row.averageRating,
    reviewCount: row.reviewCount,
    intelligence,
    version: 1,
  };
}

export function mapConvexOrderToVM(row: {
  _id: string;
  orderCode: string;
  listingId: string;
  buyerId: string;
  sellerId: string;
  listingTitleSnapshot: string;
  categorySnapshot: SaberCategoryConvex;
  unitSnapshot: string;
  sellerCitySnapshot: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
  shippingFee: number;
  total: number;
  deliveryMethod: ConvexDeliveryMethod;
  buyerCity: string;
  shippingAddress?: string;
  notes?: string;
  paymentMethodLabel?: string;
  paymentLabel?: string;
  estimatedDistanceKm?: number;
  status: ConvexOrderStatus;
  createdAt: number;
  paidAt?: number;
  preparingAt?: number;
  readyAt?: number;
  completedAt?: number;
  cancelledAt?: number;
  cancelledBy?: "buyer" | "seller" | "system";
  cancelReason?: string;
  photoUrl?: string | null;
  buyerInfo?: {
    name: string;
    city: string;
    province: string;
    whatsapp: string | null;
  };
  sellerInfo?: {
    businessName: string;
    city: string;
    province: string;
    operationalHours: string;
    pickupAddress: string | null;
    whatsapp: string | null;
  };
}): OrderVM {
  const category = convexToFrontendCategory(row.categorySnapshot);
  const status = convexToFrontendOrderStatus(row.status, row.cancelledBy);
  const paymentStatus = convexToFrontendPaymentStatus(row.status, row.paidAt);
  const deliveryMethod = convexToFrontendDeliveryMethod(row.deliveryMethod);

  const timeline: OrderTimelineEvent[] = [
    {
      key: "created",
      label: `Pesanan ${row.orderCode} dibuat`,
      at: row.createdAt,
      actorRole: "buyer",
    },
  ];
  if (row.paidAt) {
    timeline.push({
      key: "paid",
      label: "Pembayaran simulasi dikonfirmasi",
      at: row.paidAt,
      actorRole: "buyer",
    });
  }
  if (row.preparingAt) {
    timeline.push({
      key: "preparing",
      label: "Penjual menyiapkan pesanan",
      at: row.preparingAt,
      actorRole: "seller",
    });
  }
  if (row.readyAt) {
    timeline.push({
      key: "ready",
      label: "Pesanan siap diambil / diserahkan",
      at: row.readyAt,
      actorRole: "seller",
    });
  }
  if (row.completedAt) {
    timeline.push({
      key: "completed",
      label: "Pesanan selesai diterima pembeli",
      at: row.completedAt,
      actorRole: "buyer",
    });
  }
  if (row.cancelledAt) {
    timeline.push({
      key: "cancelled",
      label: row.cancelledBy === "seller" ? "Pesanan ditolak penjual" : "Pesanan dibatalkan",
      at: row.cancelledAt,
      actorRole: row.cancelledBy === "seller" ? "seller" : row.cancelledBy === "buyer" ? "buyer" : "system",
      note: row.cancelReason,
    });
  }

  const sellerName = row.sellerInfo?.businessName ?? "UMKM SABER";
  const imageUrl = row.photoUrl || categoryPlaceholderImages[category];
  const matchedPaymentMethod = PAYMENT_METHODS.find(
    (m) =>
      row.paymentMethodLabel &&
      row.paymentMethodLabel.toLowerCase().includes(m.label.toLowerCase()),
  );
  const resolvedPaymentMethodLabel =
    row.paymentMethodLabel || row.paymentLabel || PAYMENT_METHODS[0].label;

  return {
    id: row._id,
    sellerId: row.sellerId,
    sellerName,
    sellerWhatsapp: row.sellerInfo?.whatsapp ?? null,
    buyerId: row.buyerId,
    buyerName: row.buyerInfo?.name ?? "Pembeli SABER",
    buyerPhone: row.buyerInfo?.whatsapp ?? "Terbuka setelah pembayaran",
    city: row.sellerCitySnapshot,
    items: [
      {
        id: `${row._id}-item-1`,
        materialId: row.listingId,
        sellerId: row.sellerId,
        sellerName,
        materialName: row.listingTitleSnapshot,
        category,
        imageUrl,
        quantity: row.qty,
        unit: row.unitSnapshot,
        pricePerUnit: row.unitPrice,
        minimumOrder: 1,
        availableStock: row.qty,
        city: row.sellerCitySnapshot,
        status: "published",
        expiresAt: null,
      },
    ],
    subtotal: row.subtotal,
    deliveryFee: row.shippingFee,
    total: row.total,
    deliveryMethod,
    deliveryAddress:
      row.shippingAddress ??
      row.sellerInfo?.pickupAddress ??
      (deliveryMethod === "pickup" ? `Pickup di ${row.sellerCitySnapshot}` : row.buyerCity),
    pickupSchedule: row.notes,
    estimatedDistanceKm: row.estimatedDistanceKm ?? null,
    paymentMethodId: matchedPaymentMethod?.id ?? PAYMENT_METHODS[0].id,
    paymentMethodLabel: resolvedPaymentMethodLabel,
    paymentMode: "simulated",
    status,
    paymentStatus,
    cancelReason: row.cancelledBy !== "seller" ? row.cancelReason : undefined,
    rejectionReason: row.cancelledBy === "seller" ? row.cancelReason : undefined,
    timeline,
    createdAt: row.createdAt,
    updatedAt:
      row.completedAt ??
      row.cancelledAt ??
      row.readyAt ??
      row.preparingAt ??
      row.paidAt ??
      row.createdAt,
  };
}

export function mapConvexCartRowsToVM(
  rows: Array<{
    _id: string;
    listingId: string;
    quantity: number;
    sellerId: string;
    sellerName: string;
    title: string;
    category: SaberCategoryConvex;
    photoUrl: string | null;
    unit: string;
    pricePerUnit: number;
    minOrder: number;
    stock: number;
    city: string;
    status: ConvexListingStatus;
    expiresAt: number | null;
  }>,
): CartVM {
  if (rows.length === 0) {
    return { groups: [], totalItems: 0, totalAmount: 0 };
  }

  const hydratedItems: CartItemVM[] = rows.map((row) => {
    const category = convexToFrontendCategory(row.category);
    return {
      id: row._id,
      materialId: row.listingId,
      sellerId: row.sellerId,
      sellerName: row.sellerName,
      materialName: row.title,
      category,
      imageUrl: row.photoUrl || categoryPlaceholderImages[category],
      quantity: row.quantity,
      unit: row.unit,
      pricePerUnit: row.pricePerUnit,
      minimumOrder: row.minOrder,
      availableStock: row.stock,
      city: row.city,
      status: convexToFrontendListingStatus(row.status),
      expiresAt: row.expiresAt,
    };
  });

  const bySeller = new Map<string, CartItemVM[]>();
  for (const item of hydratedItems) {
    const list = bySeller.get(item.sellerId) ?? [];
    list.push(item);
    bySeller.set(item.sellerId, list);
  }

  const groups = [...bySeller.entries()].map(([sellerId, items]) => ({
    sellerId,
    sellerName: items[0].sellerName,
    city: items[0].city,
    items,
    subtotal: items.reduce((sum, i) => sum + i.quantity * i.pricePerUnit, 0),
  }));

  return {
    groups,
    totalItems: hydratedItems.reduce((sum, i) => sum + i.quantity, 0),
    totalAmount: groups.reduce((sum, g) => sum + g.subtotal, 0),
  };
}

export function buildMaterialReportsForAi(material: MaterialVM) {
  const sellerProvenance = {
    source: "seller" as const,
    reportId: material.id,
    reportedAt: new Date(material.createdAt).toISOString(),
  };
  const reports: RecordedMaterialReport[] = [];
  if (material.sellerReport) {
    reports.push({ report: material.sellerReport, provenance: sellerProvenance });
  }
  return materialFromReports(
    {
      materialCategory: material.category,
      materialName: material.name,
      materialProvenance: sellerProvenance,
    },
    reports,
  );
}

export function toUpcyclingBuyer(preferences?: UpcyclingPreferencesInput) {
  if (!preferences) return undefined;
  return {
    ...(preferences.intendedUse ? { intendedUse: preferences.intendedUse } : {}),
    ...(preferences.goalRecipeId ? { goalRecipeId: preferences.goalRecipeId } : {}),
    ...(preferences.skill ? { skill: preferences.skill } : {}),
    ...(preferences.tools && preferences.tools.length > 0 ? { tools: preferences.tools } : {}),
    ...(preferences.availableMinutes !== undefined
      ? { availableMinutes: preferences.availableMinutes }
      : {}),
    ...(preferences.budgetIdr !== undefined ? { budgetIdr: preferences.budgetIdr } : {}),
    ...(preferences.excludedProcesses && preferences.excludedProcesses.length > 0
      ? { excludedProcesses: preferences.excludedProcesses }
      : {}),
  };
}

export function inferConvexCondition(
  note: string,
  category: Category,
): "segar" | "kering" | "lembap" | "basah" | "tampak_busuk" | "tidak_jelas" {
  const lower = note.toLowerCase();
  if (lower.includes("busuk") || lower.includes("jamur")) return "tampak_busuk";
  if (lower.includes("basah")) return "basah";
  if (lower.includes("lembap") || lower.includes("lembab")) return "lembap";
  if (lower.includes("segar") || category === "organic") return "segar";
  if (lower.includes("kering") || lower.includes("bersih") || lower.includes("sortir")) return "kering";
  return "kering";
}

export function inferConvexCleanliness(
  note: string,
): "bersih" | "ada_noda" | "kotor_berat" | "tidak_jelas" {
  const lower = note.toLowerCase();
  if (lower.includes("kotor berat") || lower.includes("tercemar")) return "kotor_berat";
  if (lower.includes("noda") || lower.includes("minyak") || lower.includes("berdebu")) return "ada_noda";
  return "bersih";
}

export function toConvexClientOnnxAnalysis(analysis: MaterialDraftInput["analysis"]) {
  if (!analysis || !("analyzedAt" in analysis)) return undefined;
  if (analysis.status === "error") {
    return {
      modelVersion: analysis.modelVersion,
      status: "error" as const,
      analyzedAt: analysis.analyzedAt,
    };
  }
  return {
    modelVersion: analysis.modelVersion,
    status: analysis.status,
    predictedCategory: analysis.predictedCategory,
    confidence: analysis.confidence,
    scores: analysis.scores,
    provider: analysis.provider,
    inferenceMs: analysis.inferenceMs,
    analyzedAt: analysis.analyzedAt,
  };
}

function createSeededRng(seed: number): () => number {
  let state = (Math.floor(seed) || 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng<T>(arr: readonly T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function interleaveRandomizedMaterials(
  items: readonly MaterialVM[],
  seed: number,
): MaterialVM[] {
  if (items.length <= 1) return [...items];
  const rng = createSeededRng(seed);
  const buckets = new Map<string, MaterialVM[]>();
  for (const item of items) {
    const key = item.category;
    const list = buckets.get(key);
    if (list) list.push(item);
    else buckets.set(key, [item]);
  }
  const orderedKeys = shuffleWithRng(Array.from(buckets.keys()).sort(), rng);
  const shuffledBuckets = orderedKeys.map((key) => shuffleWithRng(buckets.get(key) ?? [], rng));

  const result: MaterialVM[] = [];
  let round = 0;
  while (result.length < items.length) {
    let added = false;
    for (const bucket of shuffledBuckets) {
      if (round < bucket.length) {
        result.push(bucket[round]);
        added = true;
      }
    }
    if (!added) break;
    round += 1;
  }
  return result;
}

export function applyClientListingFilters(
  items: MaterialVM[],
  filters?: MaterialFilters,
): Page<MaterialVM> {
  if (!filters) {
    return { items, nextCursor: null, total: items.length };
  }
  const q = filters.search?.trim().toLowerCase() ?? "";
  const cityQ = filters.city?.trim().toLowerCase() ?? "";
  const condQ = filters.conditionKeyword?.trim().toLowerCase() ?? "";

  const filtered = items.filter((item) => {
    if (filters.category && filters.category !== "all" && item.category !== filters.category) {
      return false;
    }
    if (filters.status && filters.status !== "all" && item.status !== filters.status) {
      return false;
    }
    if (
      filters.safetyStatus &&
      filters.safetyStatus !== "all" &&
      item.intelligence.safety.status !== filters.safetyStatus
    ) {
      return false;
    }
    if (
      filters.deliveryMethod &&
      filters.deliveryMethod !== "all" &&
      !item.deliveryMethods.includes(filters.deliveryMethod)
    ) {
      return false;
    }
    if (cityQ && !item.city.toLowerCase().includes(cityQ)) return false;
    if (condQ && !item.conditionNote.toLowerCase().includes(condQ)) return false;
    if (typeof filters.maxPrice === "number" && Number.isFinite(filters.maxPrice) && item.pricePerUnit > filters.maxPrice) {
      return false;
    }
    if (typeof filters.minStock === "number" && Number.isFinite(filters.minStock) && item.quantity < filters.minStock) {
      return false;
    }
    if (q) {
      const hay = `${item.name} ${item.subtype ?? ""} ${item.description} ${item.sellerName} ${item.city}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (filters.sort === "featured") {
    const randomized = interleaveRandomizedMaterials(filtered, filters.shuffleSeed ?? 1);
    return { items: randomized, nextCursor: null, total: randomized.length };
  }

  const sorted = [...filtered];
  if (filters.sort === "price_asc") {
    sorted.sort((a, b) => a.pricePerUnit - b.pricePerUnit);
  } else if (filters.sort === "price_desc") {
    sorted.sort((a, b) => b.pricePerUnit - a.pricePerUnit);
  } else if (filters.sort === "expiry_asc") {
    sorted.sort(
      (a, b) => (a.expiresAt ?? Number.MAX_SAFE_INTEGER) - (b.expiresAt ?? Number.MAX_SAFE_INTEGER),
    );
  } else {
    sorted.sort((a, b) => b.createdAt - a.createdAt);
  }

  return { items: sorted, nextCursor: null, total: sorted.length };
}
