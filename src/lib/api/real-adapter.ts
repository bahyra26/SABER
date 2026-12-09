import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  assessMaterialIntelligence,
  consultUpcycling,
  estimateEconomics,
  knowledgeBaseVersion,
  materialFromReports,
  materialSafetyPolicy,
  recommendationRulesVersion,
  recommendUpcycling,
  suitabilityRules,
  type RecordedMaterialReport,
} from "../ai";
import { categoryPlaceholderImages } from "../utils/placeholders";
import { evaluateRevisedPolicyOverlay } from "../policy/mock-revised-policy";
import type { MaterialCategory, SellerCategory } from "../materials";
import type {
  AppApi,
  CreateOrderInput,
  MaterialDraftInput,
  MaterialFilters,
  UpcyclingPreferencesInput,
} from "./contracts";
import {
  AppServiceError,
  cleanBackendErrorMessage,
  type AdminDashboardVM,
  type AuditLogVM,
  type AuthDeliveryNotice,
  type BuyerType,
  type CartItemVM,
  type CartVM,
  type Category,
  type CheckoutDraftVM,
  type DeliveryMethod,
  type DeliveryOptionVM,
  type ImpactPeriod,
  type ImpactSummary,
  type ListingStatus,
  type MaterialVM,
  type NotificationVM,
  type OrderStatus,
  type OrderTimelineEvent,
  type OrderVM,
  type Page,
  type PaymentMethodVM,
  type PaymentStatus,
  type PublicExpiredMaterialVM,
  type PublicSellerVM,
  type ReportVM,
  type RevisedBlacklistChecklist,
  type Role,
  type SellerDashboardVM,
  type TransactionVM,
  type UserVM,
} from "../../types/domain";

export type RealAdapterOptions = {
  onMutate?: () => void;
  onUserChange?: (user: UserVM | null) => void;
};

const SESSION_TOKEN_KEY = "saber.convex.session.v1";
const SELLER_VERIFIED_USER_KEY = "saber.convex.seller_verified.v1";
const AUTH_NOTICE_KEY = "saber.convex.auth_notice.v1";
const CART_STORAGE_PREFIX = "saber.convex.cart.v1:";
const CHECKOUT_STORAGE_PREFIX = "saber.convex.checkout.v1:";
const NOTIF_READ_PREFIX = "saber.convex.notif_read.v1:";

type SaberCategoryConvex = "organik" | "kain" | "kayu" | "kardus" | "plastik";
type ConvexListingStatus =
  | "draf"
  | "menunggu_analisis"
  | "menunggu_verifikasi"
  | "terbit"
  | "perlu_revisi"
  | "ditolak"
  | "habis"
  | "kedaluwarsa"
  | "ditarik";
type ConvexOrderStatus =
  | "dibuat"
  | "dibayar"
  | "disiapkan"
  | "siap"
  | "selesai"
  | "dibatalkan"
  | "kedaluwarsa_bayar";
type ConvexDeliveryMethod = "pickup" | "kurir_lokal" | "ekspedisi_antarkota";
type ConvexBlacklistSignal = "tidak_ada" | "diduga_atau_belum_jelas" | "ada";

type ConvexUserPublic = {
  _id: string;
  name: string;
  email: string;
  role: Role;
  status: "active" | "suspended";
  province: string;
  city: string;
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

type ConvexSellerProfile = {
  _id: string;
  userId: string;
  businessName: string;
  businessType: string;
  picName: string;
  province: string;
  city: string;
  pickupAddress: string;
  operationalHours: string;
  description?: string;
  verifiedBadge: boolean;
} | null;

type StoredCartEntry = {
  id: string;
  materialId: string;
  quantity: number;
};

const PAYMENT_METHODS: PaymentMethodVM[] = [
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

let cachedClientUrl: string | null = null;
let cachedClient: ConvexHttpClient | null = null;

function getClient(): ConvexHttpClient | null {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (!url) return null;
  if (cachedClient && cachedClientUrl === url) {
    return cachedClient;
  }
  cachedClientUrl = url;
  cachedClient = new ConvexHttpClient(url);
  return cachedClient;
}

function unavailable(operation: string): never {
  throw new AppServiceError(
    "UNAVAILABLE",
    `Operasi ${operation} membutuhkan NEXT_PUBLIC_CONVEX_URL yang terkonfigurasi.`,
  );
}

function requireClient(operation: string): ConvexHttpClient {
  const client = getClient();
  if (!client) unavailable(operation);
  return client;
}

function unauthenticated(message = "Silakan masuk terlebih dahulu."): never {
  throw new AppServiceError("UNAUTHENTICATED", message);
}

function readLocal(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    try {
      if (value === null) {
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, value);
      }
    } catch {
      // Ignore restricted storage contexts.
    }
  }
}

function readSessionOnly(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSessionOnly(key: string, value: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (value === null) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage failures.
  }
}

export function getStoredRealSessionToken(): string | null {
  return readLocal(SESSION_TOKEN_KEY);
}

export function getStoredRealSellerVerifiedUserId(): string | null {
  return readSessionOnly(SELLER_VERIFIED_USER_KEY);
}

export function clearRealSessionStorage() {
  writeLocal(SESSION_TOKEN_KEY, null);
  writeSessionOnly(SELLER_VERIFIED_USER_KEY, null);
  writeSessionOnly(AUTH_NOTICE_KEY, null);
}

function setAuthNotice(notice: AuthDeliveryNotice | null) {
  if (!notice) {
    writeSessionOnly(AUTH_NOTICE_KEY, null);
    return;
  }
  writeSessionOnly(AUTH_NOTICE_KEY, JSON.stringify(notice));
}

function getAuthNotice(): AuthDeliveryNotice | null {
  const raw = readSessionOnly(AUTH_NOTICE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthDeliveryNotice;
  } catch {
    return null;
  }
}

function wrapConvexError(error: unknown): never {
  if (error instanceof AppServiceError) throw error;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const message = cleanBackendErrorMessage(rawMessage);
  const lower = message.toLowerCase();

  if (
    lower.includes("sesi tidak valid") ||
    lower.includes("email atau kata sandi salah") ||
    lower.includes("kata sandi akun tidak sesuai") ||
    lower.includes("silakan masuk")
  ) {
    throw new AppServiceError("UNAUTHENTICATED", message);
  }
  if (
    lower.includes("ditangguhkan") ||
    lower.includes("tidak memiliki izin") ||
    lower.includes("tidak berhak") ||
    lower.includes("tidak dapat menjadi") ||
    lower.includes("bukan akun admin")
  ) {
    throw new AppServiceError("FORBIDDEN", message);
  }
  if (lower.includes("sudah terdaftar")) {
    throw new AppServiceError("CONFLICT", message);
  }
  if (lower.includes("stok tidak mencukupi") || lower.includes("habis")) {
    throw new AppServiceError("OUT_OF_STOCK", message);
  }
  if (lower.includes("kedaluwarsa") || lower.includes("masa tayang")) {
    throw new AppServiceError("EXPIRED", message);
  }
  if (lower.includes("diblokir") || lower.includes("terlarang")) {
    throw new AppServiceError("POLICY_BLOCKED", message);
  }
  if (lower.includes("tidak ditemukan")) {
    throw new AppServiceError("NOT_FOUND", message);
  }
  if (
    lower.includes("wajib") ||
    lower.includes("tidak valid") ||
    lower.includes("minimal") ||
    lower.includes("harus") ||
    lower.includes("salah") ||
    lower.includes("tunggu")
  ) {
    throw new AppServiceError("VALIDATION", message);
  }
  throw new AppServiceError("UNKNOWN", message);
}

function frontendToConvexCategory(category: SellerCategory): SaberCategoryConvex {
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

function convexToFrontendCategory(category: SaberCategoryConvex): MaterialCategory {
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

function convexToFrontendListingStatus(status: ConvexListingStatus): ListingStatus {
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

function frontendToConvexListingStatus(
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

function convexToFrontendDeliveryMethod(method: ConvexDeliveryMethod): DeliveryMethod {
  switch (method) {
    case "pickup":
      return "pickup";
    case "kurir_lokal":
      return "local_courier";
    case "ekspedisi_antarkota":
      return "intercity_expedition";
  }
}

function frontendToConvexDeliveryMethod(method: DeliveryMethod): ConvexDeliveryMethod {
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

function convexToFrontendOrderStatus(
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

function frontendToConvexOrderStatus(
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

function inferProvinceFromCity(city?: string): string {
  const normalized = (city ?? "").trim().toLowerCase();
  if (!normalized) return "Indonesia";
  if (normalized.includes("surabaya") || normalized.includes("malang") || normalized.includes("sidoarjo") || normalized.includes("gresik")) {
    return "Jawa Timur";
  }
  if (normalized.includes("semarang") || normalized.includes("solo") || normalized.includes("surakarta") || normalized.includes("jepara") || normalized.includes("magelang")) {
    return "Jawa Tengah";
  }
  if (normalized.includes("yogyakarta") || normalized.includes("jogja") || normalized.includes("sleman") || normalized.includes("bantul")) {
    return "DI Yogyakarta";
  }
  if (normalized.includes("bandung") || normalized.includes("bekasi") || normalized.includes("bogor") || normalized.includes("depok") || normalized.includes("cirebon")) {
    return "Jawa Barat";
  }
  if (normalized.includes("jakarta")) {
    return "DKI Jakarta";
  }
  if (normalized.includes("tangerang") || normalized.includes("serang")) {
    return "Banten";
  }
  if (normalized.includes("denpasar") || normalized.includes("badung") || normalized.includes("gianyar")) {
    return "Bali";
  }
  if (normalized.includes("medan")) return "Sumatera Utara";
  if (normalized.includes("makassar")) return "Sulawesi Selatan";
  return "Indonesia";
}

function mapFrontendBlacklistToConvex(checklist?: RevisedBlacklistChecklist) {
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

function mapConvexUserToVM(
  user: ConvexUserPublic,
  sellerProfile?: ConvexSellerProfile,
): UserVM {
  const interests = (user.buyerInterests ?? []).map(convexToFrontendCategory);
  const sellerConfigured = Boolean(
    user.role === "seller" && sellerProfile && sellerProfile.businessName,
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
    status: user.status,
    buyerType: user.buyerType ?? "individu",
    businessName: sellerProfile?.businessName ?? user.businessName ?? undefined,
    businessType: sellerProfile?.businessType ?? undefined,
    picName: sellerProfile?.picName ?? user.name,
    city: sellerProfile?.city ?? (user.city || undefined),
    address: user.address ?? sellerProfile?.pickupAddress ?? undefined,
    pickupLocation: sellerProfile?.pickupAddress ?? undefined,
    operationalHours: sellerProfile?.operationalHours ?? undefined,
    description: sellerProfile?.description ?? undefined,
    materialInterests: interests,
  };
}

function mapConvexListingToMaterialVM(row: {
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
  photoUrls?: string[];
  resolvedPhotoUrls?: string[];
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
  const baseIntelligence = assessMaterialIntelligence({
    material: materialFromReports(
      {
        materialCategory: category,
        materialName: row.jenisBahan || row.title,
        materialProvenance: provenance,
      },
      [],
    ),
    quantity: { value: Math.max(0.01, stockValue || row.quantity || 1), unit: row.unit || "kg" },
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
    availableHours: row.seller?.operationalHours ?? "Sesuai konfirmasi penjual",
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
    adminNote: row.reviewNotes ?? row.revisionNotes,
    rejectionReason: row.rejectionReason,
    approvedPolicyVersion: status === "published" ? policyOverlay.version : undefined,
    intelligence,
    version: 1,
  };
}

function mapConvexOrderToVM(row: {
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
    paymentMethodId: PAYMENT_METHODS[0].id,
    paymentMethodLabel: PAYMENT_METHODS[0].label,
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

function buildMaterialReportsForAi(material: MaterialVM) {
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

function toUpcyclingBuyer(preferences?: UpcyclingPreferencesInput) {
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

function inferConvexCondition(note: string, category: Category): "segar" | "kering" | "lembap" | "basah" | "tampak_busuk" | "tidak_jelas" {
  const lower = note.toLowerCase();
  if (lower.includes("busuk") || lower.includes("jamur")) return "tampak_busuk";
  if (lower.includes("basah")) return "basah";
  if (lower.includes("lembap") || lower.includes("lembab")) return "lembap";
  if (lower.includes("segar") || category === "organic") return "segar";
  if (lower.includes("kering") || lower.includes("bersih") || lower.includes("sortir")) return "kering";
  return "kering";
}

function inferConvexCleanliness(note: string): "bersih" | "ada_noda" | "kotor_berat" | "tidak_jelas" {
  const lower = note.toLowerCase();
  if (lower.includes("kotor berat") || lower.includes("tercemar")) return "kotor_berat";
  if (lower.includes("noda") || lower.includes("minyak") || lower.includes("berdebu")) return "ada_noda";
  return "bersih";
}

async function uploadDataUrlImagesToConvex(
  client: ConvexHttpClient,
  sessionToken: string,
  imageUrls: string[],
): Promise<{ photoIds: Id<"_storage">[]; photoUrls: string[] }> {
  const photoIds: Id<"_storage">[] = [];
  const photoUrls: string[] = [];

  for (const url of imageUrls.slice(0, 4)) {
    if (url.startsWith("data:image/svg+xml")) {
      continue;
    }
    if (!url.startsWith("data:image/")) {
      if (url.startsWith("https://")) {
        photoUrls.push(url);
      }
      continue;
    }
    const response = await fetch(url);
    const blob = await response.blob();
    const { uploadUrl } = await client
      .mutation(api.files.generateUploadUrl, { sessionToken })
      .catch(wrapConvexError);
    const uploadRes = await fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": blob.type || "image/jpeg" },
      body: blob,
    });
    if (!uploadRes.ok) {
      throw new AppServiceError(
        "UNAVAILABLE",
        "Gagal mengunggah foto bahan ke storage server. Coba unggah ulang.",
      );
    }
    const json = (await uploadRes.json()) as { storageId?: string };
    if (!json.storageId) {
      throw new AppServiceError(
        "UNAVAILABLE",
        "Respons storage foto tidak valid. Coba unggah ulang.",
      );
    }
    photoIds.push(json.storageId as Id<"_storage">);
  }

  return { photoIds, photoUrls };
}

function toConvexClientOnnxAnalysis(analysis: MaterialDraftInput["analysis"]) {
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

function readCartEntries(userId: string): StoredCartEntry[] {
  const raw = readLocal(`${CART_STORAGE_PREFIX}${userId}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredCartEntry =>
        Boolean(item) &&
        typeof item.id === "string" &&
        typeof item.materialId === "string" &&
        typeof item.quantity === "number" &&
        item.quantity > 0,
    );
  } catch {
    return [];
  }
}

function writeCartEntries(userId: string, entries: StoredCartEntry[]) {
  writeLocal(`${CART_STORAGE_PREFIX}${userId}`, JSON.stringify(entries));
}

function readCheckoutDrafts(userId: string): Record<string, CheckoutDraftVM> {
  const raw = readLocal(`${CHECKOUT_STORAGE_PREFIX}${userId}`);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, CheckoutDraftVM>;
  } catch {
    return {};
  }
}

function writeCheckoutDrafts(userId: string, drafts: Record<string, CheckoutDraftVM>) {
  writeLocal(`${CHECKOUT_STORAGE_PREFIX}${userId}`, JSON.stringify(drafts));
}

function readNotifReadIds(userId: string): Set<string> {
  const raw = readLocal(`${NOTIF_READ_PREFIX}${userId}`);
  if (!raw) return new Set();
  try {
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

function writeNotifReadIds(userId: string, ids: Set<string>) {
  writeLocal(`${NOTIF_READ_PREFIX}${userId}`, JSON.stringify([...ids]));
}

export function createRealApi(options?: RealAdapterOptions): AppApi {
  const notifyChange = () => options?.onMutate?.();
  const notifyUser = (user: UserVM | null) => {
    options?.onUserChange?.(user);
    options?.onMutate?.();
  };

  function requireToken(): string {
    const token = getStoredRealSessionToken();
    if (!token) unauthenticated();
    return token;
  }

  async function requireCurrentUser(client: ConvexHttpClient): Promise<{
    token: string;
    user: UserVM;
    rawProvince: string;
  }> {
    const token = requireToken();
    const res = await client.query(api.auth.me, { sessionToken: token }).catch(wrapConvexError);
    if (!res) {
      clearRealSessionStorage();
      notifyChange();
      unauthenticated("Sesi Anda telah berakhir. Silakan masuk kembali.");
    }
    return {
      token,
      user: mapConvexUserToVM(res.user, res.sellerProfile),
      rawProvince: res.user.province || inferProvinceFromCity(res.user.city),
    };
  }

  async function hydrateCart(client: ConvexHttpClient, userId: string): Promise<CartVM> {
    const entries = readCartEntries(userId);
    if (entries.length === 0) {
      return { groups: [], totalItems: 0, totalAmount: 0 };
    }

    const settled = await Promise.all(
      entries.map(async (entry): Promise<CartItemVM | null> => {
        try {
          const detail = await client.query(api.listings.getPublicDetail, {
            listingId: entry.materialId as Id<"listings">,
          });
          if (!detail) return null;
          const material = mapConvexListingToMaterialVM(detail);
          return {
            id: entry.id,
            materialId: material.id,
            sellerId: material.sellerId,
            sellerName: material.sellerName,
            materialName: material.name,
            category: material.category,
            imageUrl: material.imageUrls[0] ?? categoryPlaceholderImages[material.category],
            quantity: entry.quantity,
            unit: material.unit,
            pricePerUnit: material.pricePerUnit,
            minimumOrder: material.minimumOrder,
            availableStock: material.quantity,
            city: material.city,
            status: material.status,
            expiresAt: material.expiresAt,
          };
        } catch {
          return null;
        }
      }),
    );
    const hydratedItems = settled.filter((item): item is CartItemVM => item !== null);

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

  function applyClientListingFilters(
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

  return {
    auth: {
      async me() {
        const client = getClient();
        const token = getStoredRealSessionToken();
        if (!client || !token) return null;
        try {
          const res = await client.query(api.auth.me, { sessionToken: token });
          if (!res) {
            clearRealSessionStorage();
            return null;
          }
          writeSessionOnly(
            SELLER_VERIFIED_USER_KEY,
            res.sellerSessionVerified ? res.user._id : null,
          );
          return mapConvexUserToVM(res.user, res.sellerProfile);
        } catch {
          return null;
        }
      },
      async signIn(email, password) {
        const client = requireClient("auth.signIn");
        const res = await client
          .mutation(api.auth.login, { email, password })
          .catch(wrapConvexError);
        writeLocal(SESSION_TOKEN_KEY, res.sessionToken);
        writeSessionOnly(SELLER_VERIFIED_USER_KEY, null);
        setAuthNotice(null);
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async signInDemo() {
        throw new AppServiceError(
          "FORBIDDEN",
          "Login instan demo hanya tersedia pada mode Mock Demo. Pada mode Real, masuk dengan email dan kata sandi akun terdaftar.",
        );
      },
      async signUpSeller(input) {
        const client = requireClient("auth.signUpSeller");
        const res = await client
          .mutation(api.auth.register, {
            name: input.name,
            email: input.email,
            password: input.password,
            role: "seller",
            whatsapp: input.phone,
            city: "",
            province: "",
          })
          .catch(wrapConvexError);
        writeLocal(SESSION_TOKEN_KEY, res.sessionToken);
        writeSessionOnly(SELLER_VERIFIED_USER_KEY, res.user._id);
        setAuthNotice({
          email: res.user.email,
          deliveryMode: res.emailVerification.deliveryMode,
          demoCode: res.emailVerification.demoVerificationPreview?.code,
          demoToken: res.emailVerification.demoVerificationPreview?.token,
          notice: res.emailVerification.demoVerificationPreview?.notice,
        });
        const mapped = mapConvexUserToVM(res.user, null);
        notifyUser(mapped);
        return mapped;
      },
      async signUpBuyer(input) {
        const client = requireClient("auth.signUpBuyer");
        const res = await client
          .mutation(api.auth.register, {
            name: input.name,
            email: input.email,
            password: input.password,
            role: "buyer",
            whatsapp: input.phone,
            city: "",
            province: "",
          })
          .catch(wrapConvexError);
        writeLocal(SESSION_TOKEN_KEY, res.sessionToken);
        writeSessionOnly(SELLER_VERIFIED_USER_KEY, null);
        setAuthNotice({
          email: res.user.email,
          deliveryMode: res.emailVerification.deliveryMode,
          demoCode: res.emailVerification.demoVerificationPreview?.code,
          demoToken: res.emailVerification.demoVerificationPreview?.token,
          notice: res.emailVerification.demoVerificationPreview?.notice,
        });
        const mapped = mapConvexUserToVM(res.user, null);
        notifyUser(mapped);
        return mapped;
      },
      async activateSeller(input) {
        const client = requireClient("auth.activateSeller");
        const token = requireToken();
        const res = await client
          .mutation(api.auth.activateSeller, {
            sessionToken: token,
            email: input.email,
            password: input.password,
            businessName: input.businessName,
            businessType: input.businessType,
            picName: input.picName,
            whatsapp: input.phone,
            province: inferProvinceFromCity(input.city),
            city: input.city,
            address: input.address,
            pickupAddress: input.pickupLocation,
            operationalHours: input.operationalHours,
            description: input.description,
            avatarUrl: input.avatarUrl,
          })
          .catch(wrapConvexError);
        writeSessionOnly(SELLER_VERIFIED_USER_KEY, res.user._id);
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async verifySellerSession(email, password) {
        const client = requireClient("auth.verifySellerSession");
        const token = requireToken();
        const res = await client
          .mutation(api.auth.verifySellerCredentials, {
            sessionToken: token,
            email,
            password,
          })
          .catch(wrapConvexError);
        writeSessionOnly(SELLER_VERIFIED_USER_KEY, res.user._id);
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async signInAdmin(email, password) {
        const client = requireClient("auth.signInAdmin");
        const res = await client
          .mutation(api.auth.login, { email, password })
          .catch(wrapConvexError);
        if (res.user.role !== "admin") {
          await client.mutation(api.auth.logout, { sessionToken: res.sessionToken }).catch(() => {});
          throw new AppServiceError("FORBIDDEN", "Akun ini bukan akun admin yang terotorisasi.");
        }
        writeLocal(SESSION_TOKEN_KEY, res.sessionToken);
        writeSessionOnly(SELLER_VERIFIED_USER_KEY, null);
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async signOut() {
        const client = getClient();
        const token = getStoredRealSessionToken();
        if (client && token) {
          await client.mutation(api.auth.logout, { sessionToken: token }).catch(() => {});
        }
        clearRealSessionStorage();
        notifyUser(null);
      },
      async requestPasswordReset(email) {
        const client = requireClient("auth.requestPasswordReset");
        const res = await client
          .mutation(api.auth.requestPasswordReset, { email })
          .catch(wrapConvexError);
        return {
          message: res.message,
          deliveryMode: res.deliveryMode,
          demoCode: res.demoResetPreview?.code,
        };
      },
      async confirmPasswordReset(input) {
        const client = requireClient("auth.confirmPasswordReset");
        const res = await client
          .mutation(api.auth.confirmPasswordReset, {
            token: input.token,
            email: input.email,
            code: input.code,
            newPassword: input.newPassword,
          })
          .catch(wrapConvexError);
        clearRealSessionStorage();
        notifyUser(null);
        return res;
      },
      async changePassword(currentPassword, newPassword) {
        const client = requireClient("auth.changePassword");
        const token = requireToken();
        return await client
          .mutation(api.auth.changePassword, {
            sessionToken: token,
            currentPassword,
            newPassword,
          })
          .catch(wrapConvexError);
      },
      async getEmailVerificationStatus() {
        const client = getClient();
        const token = getStoredRealSessionToken();
        if (!client || !token) return null;
        try {
          return await client.query(api.auth.getVerificationStatus, { sessionToken: token });
        } catch {
          return null;
        }
      },
      async verifyEmailByCode(code, email) {
        const client = requireClient("auth.verifyEmailByCode");
        const token = getStoredRealSessionToken();
        const res = await client
          .mutation(api.auth.verifyEmailByCode, {
            sessionToken: token ?? undefined,
            email: token ? undefined : email,
            code,
          })
          .catch(wrapConvexError);
        setAuthNotice(null);
        const mapped = res.user ? mapConvexUserToVM(res.user, res.sellerProfile ?? null) : null;
        if (token && mapped) notifyUser(mapped);
        else notifyChange();
        return { verified: res.verified, user: mapped };
      },
      async verifyEmailByToken(verifyToken) {
        const client = requireClient("auth.verifyEmailByToken");
        const res = await client
          .mutation(api.auth.verifyEmailByToken, { token: verifyToken })
          .catch(wrapConvexError);
        setAuthNotice(null);
        const token = getStoredRealSessionToken();
        if (token) {
          const refreshed = await this.me();
          if (refreshed) notifyUser(refreshed);
          return { verified: res.verified, user: refreshed };
        }
        notifyChange();
        return { verified: res.verified, user: null };
      },
      async resendVerificationEmail(email) {
        const client = requireClient("auth.resendVerificationEmail");
        const token = getStoredRealSessionToken();
        const res = await client
          .mutation(api.auth.resendVerification, {
            sessionToken: token ?? undefined,
            email: token ? undefined : email,
          })
          .catch(wrapConvexError);
        setAuthNotice({
          email,
          deliveryMode: res.deliveryMode,
          demoCode: res.demoVerificationPreview?.code,
          demoToken: res.demoVerificationPreview?.token,
          notice: res.demoVerificationPreview?.notice,
        });
        return {
          sent: res.sent,
          expiresAt: res.expiresAt,
          cooldownSeconds: res.cooldownSeconds,
          deliveryMode: res.deliveryMode,
          demoCode: res.demoVerificationPreview?.code,
          demoToken: res.demoVerificationPreview?.token,
          notice: res.demoVerificationPreview?.notice,
        };
      },
      getLastAuthNotice() {
        return getAuthNotice();
      },
    },
    profiles: {
      async completeSellerProfile(input) {
        const client = requireClient("profiles.completeSellerProfile");
        const token = requireToken();
        const res = await client
          .mutation(api.profiles.updateSellerProfile, {
            sessionToken: token,
            name: input.picName,
            whatsapp: input.phone,
            avatarUrl: input.avatarUrl,
            businessName: input.businessName,
            businessType: input.businessType,
            picName: input.picName,
            province: inferProvinceFromCity(input.city),
            city: input.city,
            pickupAddress: input.pickupLocation,
            operationalHours: input.operationalHours || "Senin-Sabtu, 08.00-17.00 WIB",
            description: input.description,
          })
          .catch(wrapConvexError);
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async completeBuyerProfile(input) {
        const client = requireClient("profiles.completeBuyerProfile");
        const token = requireToken();
        const res = await client
          .mutation(api.auth.completeOnboarding, {
            sessionToken: token,
            name: input.name,
            province: inferProvinceFromCity(input.city),
            city: input.city,
            whatsapp: input.phone,
            avatarUrl: input.avatarUrl,
            address: input.address,
            buyerType: input.buyerType,
            businessName: input.businessName,
            buyerInterests: input.materialInterests.map(frontendToConvexCategory),
          })
          .catch(wrapConvexError);
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async updateBuyer(patch) {
        const client = requireClient("profiles.updateBuyer");
        const token = requireToken();
        const updated = await client
          .mutation(api.profiles.updateBuyerProfile, {
            sessionToken: token,
            name: patch.name,
            province: patch.city ? inferProvinceFromCity(patch.city) : undefined,
            city: patch.city,
            whatsapp: patch.phone,
            avatarUrl: patch.avatarUrl,
            buyerType: patch.buyerType,
            address: patch.address,
            businessName: patch.businessName,
            buyerInterests: patch.materialInterests?.map(frontendToConvexCategory),
          })
          .catch(wrapConvexError);
        const mapped = mapConvexUserToVM(updated, updated.sellerProfile ?? null);
        notifyUser(mapped);
        return mapped;
      },
      async updateSeller(patch) {
        const client = requireClient("profiles.updateSeller");
        const token = requireToken();
        const res = await client
          .mutation(api.profiles.updateSellerProfile, {
            sessionToken: token,
            name: patch.name ?? patch.picName,
            whatsapp: patch.phone,
            avatarUrl: patch.avatarUrl,
            businessName: patch.businessName,
            businessType: patch.businessType || "UMKM",
            picName: patch.picName,
            province: inferProvinceFromCity(patch.city),
            city: patch.city,
            pickupAddress: patch.pickupLocation || patch.address,
            operationalHours: patch.operationalHours,
            description: patch.description,
          })
          .catch(wrapConvexError);
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async getPublicSeller(sellerId): Promise<PublicSellerVM | null> {
        const client = getClient();
        if (!client) return null;
        try {
          const res = await client.query(api.profiles.getPublicSeller, {
            sellerId: sellerId as Id<"users">,
          });
          if (!res) return null;
          return {
            id: res.sellerId,
            businessName: res.businessName,
            city: res.city,
            operationalHours: res.operationalHours,
            description: res.description ?? undefined,
            activeListingsCount: res.activeListingsCount,
          };
        } catch {
          return null;
        }
      },
    },
    seller: {
      async getDashboard(period: ImpactPeriod = "all"): Promise<SellerDashboardVM> {
        const client = requireClient("seller.getDashboard");
        const token = requireToken();
        const [impactRes, listingsRes, ordersRes] = await Promise.all([
          client.query(api.impact.getSellerImpact, { sessionToken: token, period }).catch(wrapConvexError),
          client.query(api.listings.listMine, { sessionToken: token }).catch(wrapConvexError),
          client.query(api.orders.listSellerOrders, { sessionToken: token }).catch(wrapConvexError),
        ]);

        const materials = listingsRes.map((row) => mapConvexListingToMaterialVM(row));
        const orders = ordersRes.map((row) => mapConvexOrderToVM(row));
        const now = Date.now();
        const expiringSoonCount = materials.filter(
          (m) => m.status === "published" && m.expiresAt && m.expiresAt > now && m.expiresAt - now <= 24 * 3600 * 1000,
        ).length;

        const impact: ImpactSummary = {
          completedOrderCount: impactRes.summary.completedOrdersCount,
          transferredKnownWeightKg: impactRes.summary.totalKgDiverted,
          ordersWithKnownWeight: Math.max(
            0,
            impactRes.summary.completedOrdersCount - impactRes.summary.nonKgOrdersCount,
          ),
          itemsWithUnknownWeight: impactRes.summary.nonKgOrdersCount,
          estimatedSellerRevenueIdr: impactRes.summary.estimatedRevenueIdr,
          mode: impactRes.isSimulation ? "simulated" : "real",
          period,
          periodStart: null,
          periodEnd: now,
        };

        return {
          activeCount: impactRes.operational.activeListings,
          pendingCount: impactRes.operational.pendingListings,
          revisionOrRejectedCount: materials.filter(
            (m) => m.status === "revision_required" || m.status === "rejected",
          ).length,
          newOrdersCount: impactRes.operational.incomingOrders,
          expiringSoonCount,
          settledRevenueIdr: impactRes.summary.estimatedRevenueIdr,
          impact,
          recentMaterials: materials.slice(0, 6),
          recentOrders: orders.slice(0, 6),
        };
      },
      async listTransactions(): Promise<Page<TransactionVM>> {
        const client = requireClient("seller.listTransactions");
        const token = requireToken();
        const ordersRes = await client
          .query(api.orders.listSellerOrders, { sessionToken: token })
          .catch(wrapConvexError);

        const items: TransactionVM[] = ordersRes.map((o) => ({
          id: `trx-${o._id}`,
          orderId: o._id,
          sellerId: o.sellerId,
          buyerName: o.buyerInfo.name,
          materialSummary: `${o.listingTitleSnapshot} (${o.qty} ${o.unitSnapshot})`,
          grossAmount: o.total,
          deliveryFee: o.shippingFee,
          netAmount: o.subtotal,
          status:
            o.status === "selesai"
              ? "settled"
              : o.status === "dibatalkan" || o.status === "kedaluwarsa_bayar"
                ? "cancelled"
                : "pending",
          createdAt: o.createdAt,
        }));
        return { items, nextCursor: null, total: items.length };
      },
    },
    impact: {
      async getSellerImpact(period: ImpactPeriod = "all"): Promise<ImpactSummary> {
        const client = requireClient("impact.getSellerImpact");
        const token = requireToken();
        const res = await client
          .query(api.impact.getSellerImpact, { sessionToken: token, period })
          .catch(wrapConvexError);
        return {
          completedOrderCount: res.summary.completedOrdersCount,
          transferredKnownWeightKg: res.summary.totalKgDiverted,
          ordersWithKnownWeight: Math.max(
            0,
            res.summary.completedOrdersCount - res.summary.nonKgOrdersCount,
          ),
          itemsWithUnknownWeight: res.summary.nonKgOrdersCount,
          estimatedSellerRevenueIdr: res.summary.estimatedRevenueIdr,
          mode: res.isSimulation ? "simulated" : "real",
          period,
          periodStart: null,
          periodEnd: Date.now(),
        };
      },
      async getPlatformImpact(period: ImpactPeriod = "all"): Promise<ImpactSummary> {
        const client = requireClient("impact.getPlatformImpact");
        const res = await client
          .query(api.impact.getPlatformImpact, { period })
          .catch(wrapConvexError);
        return {
          completedOrderCount: res.summary.completedOrdersCount,
          transferredKnownWeightKg: res.summary.totalKgDiverted,
          ordersWithKnownWeight: Math.max(
            0,
            res.summary.completedOrdersCount - res.summary.nonKgOrdersCount,
          ),
          itemsWithUnknownWeight: res.summary.nonKgOrdersCount,
          estimatedSellerRevenueIdr: res.summary.estimatedSellerRevenueIdr,
          mode: res.isSimulation ? "simulated" : "real",
          period,
          periodStart: null,
          periodEnd: Date.now(),
        };
      },
    },
    materials: {
      async previewPolicyConstraints(input) {
        const ts = Date.now();
        const intelligence = assessMaterialIntelligence({
          material: materialFromReports(
            {
              materialCategory: input.category,
              materialName: input.name?.trim() || "Pratinjau Material",
              materialProvenance: {
                source: "seller",
                reportId: "local-preview",
                reportedAt: new Date(ts).toISOString(),
              },
            },
            input.sellerReport
              ? [
                  {
                    report: input.sellerReport,
                    provenance: {
                      source: "seller",
                      reportId: "local-preview",
                      reportedAt: new Date(ts).toISOString(),
                    },
                  },
                ]
              : [],
          ),
          quantity: { value: Math.max(0.01, input.quantity ?? 1), unit: input.unit?.trim() || "kg" },
          ...(input.intendedUse ? { intendedUse: input.intendedUse } : {}),
        });
        return evaluateRevisedPolicyOverlay({
          category: input.category,
          city: input.city,
          pickupAddress: input.pickupAddress,
          declaredFreeOfProhibitedMaterials: input.declaredFreeOfProhibitedMaterials,
          generatedAt: input.generatedAt,
          sellerReport: input.sellerReport,
          sellerBlacklistChecklist: input.sellerBlacklistChecklist,
          intelligence,
        });
      },
      async listMine(filters?: MaterialFilters): Promise<Page<MaterialVM>> {
        const client = requireClient("materials.listMine");
        const token = requireToken();
        const rows = await client
          .query(api.listings.listMine, {
            sessionToken: token,
            status: frontendToConvexListingStatus(filters?.status),
            search: filters?.search,
          })
          .catch(wrapConvexError);
        const mapped = rows.map((r) => mapConvexListingToMaterialVM(r));
        return applyClientListingFilters(mapped, filters);
      },
      async getMine(id: string): Promise<MaterialVM | null> {
        const client = requireClient("materials.getMine");
        const token = requireToken();
        const row = await client
          .query(api.listings.getMine, {
            sessionToken: token,
            listingId: id as Id<"listings">,
          })
          .catch(() => null);
        return row ? mapConvexListingToMaterialVM(row) : null;
      },
      async saveDraft(input: MaterialDraftInput): Promise<MaterialVM> {
        const client = requireClient("materials.saveDraft");
        const token = requireToken();
        const { photoIds, photoUrls } = await uploadDataUrlImagesToConvex(
          client,
          token,
          input.imageUrls,
        );
        const res = await client
          .mutation(api.listings.saveDraft, {
            sessionToken: token,
            listingId: input.id ? (input.id as Id<"listings">) : undefined,
            title: input.name,
            description: input.description,
            category: frontendToConvexCategory(input.category),
            jenisBahan: input.subtype?.trim() || input.name,
            condition: inferConvexCondition(input.conditionNote, input.category),
            cleanliness: inferConvexCleanliness(input.conditionNote),
            conditionNote: input.conditionNote,
            quantity: input.quantity,
            unit: input.unit,
            minOrder: input.minimumOrder,
            pricePerUnit: Math.round(input.pricePerUnit),
            province: inferProvinceFromCity(input.city),
            city: input.city,
            pickupAddress: input.pickupAddress,
            photoIds,
            photoUrls,
            generatedAt: input.generatedAt ?? undefined,
            blacklistChecklist: mapFrontendBlacklistToConvex(input.sellerBlacklistChecklist),
            declaredFreeOfProhibited: input.declaredFreeOfProhibitedMaterials,
            clientOnnxAnalysis: toConvexClientOnnxAnalysis(input.analysis),
          })
          .catch(wrapConvexError);
        notifyChange();
        const detail = await client.query(api.listings.getMine, {
          sessionToken: token,
          listingId: res.listingId,
        });
        if (!detail) throw new AppServiceError("NOT_FOUND", "Draf tidak ditemukan setelah disimpan.");
        return mapConvexListingToMaterialVM(detail);
      },
      async submitForReview(id: string): Promise<MaterialVM> {
        const client = requireClient("materials.submitForReview");
        const token = requireToken();
        await client
          .mutation(api.listings.submitDraft, {
            sessionToken: token,
            listingId: id as Id<"listings">,
          })
          .catch(wrapConvexError);
        notifyChange();
        const detail = await client.query(api.listings.getMine, {
          sessionToken: token,
          listingId: id as Id<"listings">,
        });
        if (!detail) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        return mapConvexListingToMaterialVM(detail);
      },
      async createAndSubmit(input: MaterialDraftInput): Promise<MaterialVM> {
        const client = requireClient("materials.createAndSubmit");
        const token = requireToken();
        const { photoIds, photoUrls } = await uploadDataUrlImagesToConvex(
          client,
          token,
          input.imageUrls,
        );
        const res = await client
          .mutation(api.listings.createAndSubmit, {
            sessionToken: token,
            title: input.name,
            description: input.description,
            category: frontendToConvexCategory(input.category),
            jenisBahan: input.subtype?.trim() || input.name,
            condition: inferConvexCondition(input.conditionNote, input.category),
            cleanliness: inferConvexCleanliness(input.conditionNote),
            conditionNote: input.conditionNote,
            quantity: input.quantity,
            unit: input.unit,
            minOrder: input.minimumOrder,
            pricePerUnit: Math.round(input.pricePerUnit),
            province: inferProvinceFromCity(input.city),
            city: input.city,
            pickupAddress: input.pickupAddress,
            photoIds,
            photoUrls,
            generatedAt: input.generatedAt ?? undefined,
            blacklistChecklist: mapFrontendBlacklistToConvex(input.sellerBlacklistChecklist),
            declaredFreeOfProhibited: input.declaredFreeOfProhibitedMaterials,
            clientOnnxAnalysis: toConvexClientOnnxAnalysis(input.analysis),
          })
          .catch(wrapConvexError);
        notifyChange();
        const detail = await client.query(api.listings.getMine, {
          sessionToken: token,
          listingId: res.listingId,
        });
        if (!detail) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan setelah diajukan.");
        return mapConvexListingToMaterialVM(detail);
      },
      async update(id: string, patch: MaterialDraftInput): Promise<MaterialVM> {
        const client = requireClient("materials.update");
        const token = requireToken();
        const { photoIds, photoUrls } = await uploadDataUrlImagesToConvex(
          client,
          token,
          patch.imageUrls,
        );
        await client
          .mutation(api.listings.updateMine, {
            sessionToken: token,
            listingId: id as Id<"listings">,
            title: patch.name,
            description: patch.description,
            jenisBahan: patch.subtype?.trim() || patch.name,
            condition: inferConvexCondition(patch.conditionNote, patch.category),
            cleanliness: inferConvexCleanliness(patch.conditionNote),
            conditionNote: patch.conditionNote,
            quantity: patch.quantity,
            minOrder: patch.minimumOrder,
            pricePerUnit: Math.round(patch.pricePerUnit),
            pickupAddress: patch.pickupAddress,
            photoIds: photoIds.length > 0 ? photoIds : undefined,
            photoUrls: photoUrls.length > 0 ? photoUrls : undefined,
            blacklistChecklist: mapFrontendBlacklistToConvex(patch.sellerBlacklistChecklist),
            declaredFreeOfProhibited: patch.declaredFreeOfProhibitedMaterials,
          })
          .catch(wrapConvexError);
        notifyChange();
        const detail = await client.query(api.listings.getMine, {
          sessionToken: token,
          listingId: id as Id<"listings">,
        });
        if (!detail) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        return mapConvexListingToMaterialVM(detail);
      },
      async removeDraft(id: string): Promise<void> {
        const client = requireClient("materials.removeDraft");
        const token = requireToken();
        await client
          .mutation(api.listings.removeDraft, {
            sessionToken: token,
            listingId: id as Id<"listings">,
          })
          .catch(wrapConvexError);
        notifyChange();
      },
      async deactivate(id: string): Promise<MaterialVM> {
        const client = requireClient("materials.deactivate");
        const token = requireToken();
        await client
          .mutation(api.listings.withdraw, {
            sessionToken: token,
            listingId: id as Id<"listings">,
          })
          .catch(wrapConvexError);
        notifyChange();
        const detail = await client.query(api.listings.getMine, {
          sessionToken: token,
          listingId: id as Id<"listings">,
        });
        if (!detail) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        return mapConvexListingToMaterialVM(detail);
      },
      async listPublished(filters?: MaterialFilters): Promise<Page<MaterialVM>> {
        const client = requireClient("materials.listPublished");
        const res = await client
          .query(api.listings.listPublic, {
            search: filters?.search,
            category:
              filters?.category && filters.category !== "all" && filters.category !== "unknown"
                ? frontendToConvexCategory(filters.category)
                : undefined,
            city: filters?.city,
            maxPrice: filters?.maxPrice,
            sort: filters?.sort,
            limit: 48,
          })
          .catch(wrapConvexError);
        const mapped = res.items.map((item) => mapConvexListingToMaterialVM(item));
        const filtered = applyClientListingFilters(mapped, filters);
        const start = filters?.cursor ? Number(filters.cursor) : 0;
        const offset = Number.isFinite(start) && start >= 0 ? start : 0;
        const limit = filters?.limit && filters.limit > 0 ? filters.limit : 24;
        const slice = filtered.items.slice(offset, offset + limit);
        const nextCursor = offset + slice.length < filtered.items.length ? String(offset + slice.length) : null;
        return { items: slice, nextCursor, total: filtered.items.length };
      },
      async listExpiredPublic(filters?: MaterialFilters): Promise<Page<PublicExpiredMaterialVM>> {
        const client = requireClient("materials.listExpiredPublic");
        const rows = await client
          .query(api.listings.listExpiredPublic, {
            category:
              filters?.category && filters.category !== "all" && filters.category !== "unknown"
                ? frontendToConvexCategory(filters.category)
                : undefined,
            limit: filters?.limit ?? 24,
          })
          .catch(wrapConvexError);
        const items: PublicExpiredMaterialVM[] = rows.map((row) => {
          const category = convexToFrontendCategory(row.category);
          return {
            id: row._id,
            sellerId: "convex-seller",
            sellerName: "UMKM SABER",
            name: row.title,
            category,
            subtype: row.jenisBahan,
            imageUrls: row.photoUrls.length ? row.photoUrls : [categoryPlaceholderImages[category]],
            quantity: 0,
            unit: row.unit,
            pricePerUnit: row.pricePerUnit,
            city: row.city,
            characteristics: category === "organic" ? "perishable" : "dry_durable",
            expiresAt: row.expiresAt,
            status: "expired",
            canPurchase: false,
          };
        });
        return { items, nextCursor: null, total: items.length };
      },
      async getPublished(id: string): Promise<MaterialVM | null> {
        const client = getClient();
        if (!client) return null;
        try {
          const detail = await client.query(api.listings.getPublicDetail, {
            listingId: id as Id<"listings">,
          });
          return detail ? mapConvexListingToMaterialVM(detail) : null;
        } catch {
          return null;
        }
      },
      async getMaterialForBuyerView(id: string): Promise<MaterialVM | null> {
        return this.getPublished(id);
      },
    },
    ai: {
      async getRecommendations(materialId, preferences) {
        const client = requireClient("ai.getRecommendations");
        requireToken();
        const detail = await client
          .query(api.listings.getPublicDetail, {
            listingId: materialId as Id<"listings">,
          })
          .catch(wrapConvexError);
        if (!detail) {
          throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan di katalog publik.");
        }
        const material = mapConvexListingToMaterialVM(detail);
        return recommendUpcycling({
          material: buildMaterialReportsForAi(material),
          quantity: { value: Math.max(0.01, material.quantity || 1), unit: material.unit },
          buyer: toUpcyclingBuyer(preferences),
        });
      },
      async consult(materialId, request, preferences) {
        const client = requireClient("ai.consult");
        requireToken();
        const detail = await client
          .query(api.listings.getPublicDetail, {
            listingId: materialId as Id<"listings">,
          })
          .catch(wrapConvexError);
        if (!detail) {
          throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan di katalog publik.");
        }
        const material = mapConvexListingToMaterialVM(detail);
        return consultUpcycling(
          {
            material: buildMaterialReportsForAi(material),
            quantity: { value: Math.max(0.01, material.quantity || 1), unit: material.unit },
            buyer: toUpcyclingBuyer(preferences),
          },
          request,
        );
      },
      async estimateBatchEconomics(input) {
        requireToken();
        const { yieldUnit, ...rest } = input;
        return estimateEconomics(rest, yieldUnit);
      },
    },
    cart: {
      async getMine(): Promise<CartVM> {
        const client = requireClient("cart.getMine");
        const { user } = await requireCurrentUser(client);
        return hydrateCart(client, user.id);
      },
      async addItem(materialId: string, quantity: number): Promise<CartVM> {
        const client = requireClient("cart.addItem");
        const { user } = await requireCurrentUser(client);
        if (!Number.isFinite(quantity) || quantity <= 0) {
          throw new AppServiceError("VALIDATION", "Jumlah pembelian tidak valid.");
        }
        const detail = await client
          .query(api.listings.getPublicDetail, { listingId: materialId as Id<"listings"> })
          .catch(wrapConvexError);
        if (!detail) {
          throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        }
        if (detail.seller.sellerId === user.id) {
          throw new AppServiceError("FORBIDDEN", "Anda tidak dapat membeli bahan milik sendiri.");
        }
        if (!detail.purchasable) {
          throw new AppServiceError("OUT_OF_STOCK", "Material sudah habis atau masa tayangnya berakhir.");
        }

        const entries = readCartEntries(user.id);
        const existing = entries.find((e) => e.materialId === materialId);
        const nextQty = (existing?.quantity ?? 0) + quantity;
        if (nextQty < detail.minOrder) {
          throw new AppServiceError(
            "VALIDATION",
            `Minimum pembelian untuk bahan ini adalah ${detail.minOrder} ${detail.unit}.`,
          );
        }
        if (nextQty > detail.stock) {
          throw new AppServiceError(
            "OUT_OF_STOCK",
            `Stok tersedia hanya ${detail.stock} ${detail.unit}.`,
          );
        }

        if (existing) {
          existing.quantity = nextQty;
        } else {
          entries.push({
            id: `cart-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            materialId,
            quantity: nextQty,
          });
        }
        writeCartEntries(user.id, entries);
        notifyChange();
        return hydrateCart(client, user.id);
      },
      async updateQuantity(itemId: string, quantity: number): Promise<CartVM> {
        const client = requireClient("cart.updateQuantity");
        const { user } = await requireCurrentUser(client);
        const entries = readCartEntries(user.id);
        const idx = entries.findIndex((e) => e.id === itemId);
        if (idx === -1) throw new AppServiceError("NOT_FOUND", "Item keranjang tidak ditemukan.");
        if (quantity <= 0) {
          entries.splice(idx, 1);
        } else {
          entries[idx].quantity = quantity;
        }
        writeCartEntries(user.id, entries);
        notifyChange();
        return hydrateCart(client, user.id);
      },
      async removeItem(itemId: string): Promise<CartVM> {
        const client = requireClient("cart.removeItem");
        const { user } = await requireCurrentUser(client);
        const entries = readCartEntries(user.id).filter((e) => e.id !== itemId);
        writeCartEntries(user.id, entries);
        notifyChange();
        return hydrateCart(client, user.id);
      },
    },
    checkout: {
      async createDraft(sellerId: string): Promise<CheckoutDraftVM> {
        const client = requireClient("checkout.createDraft");
        const { user } = await requireCurrentUser(client);
        const cart = await hydrateCart(client, user.id);
        const group = cart.groups.find((g) => g.sellerId === sellerId);
        if (!group || group.items.length === 0) {
          throw new AppServiceError("NOT_FOUND", "Tidak ada item keranjang untuk penjual ini.");
        }
        const draft: CheckoutDraftVM = {
          id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          sellerId: group.sellerId,
          sellerName: group.sellerName,
          city: group.city,
          items: group.items,
          subtotal: group.subtotal,
          createdAt: Date.now(),
        };
        const drafts = readCheckoutDrafts(user.id);
        drafts[draft.id] = draft;
        writeCheckoutDrafts(user.id, drafts);
        return draft;
      },
      async getDraft(checkoutId: string): Promise<CheckoutDraftVM | null> {
        const client = requireClient("checkout.getDraft");
        const { user } = await requireCurrentUser(client);
        const drafts = readCheckoutDrafts(user.id);
        return drafts[checkoutId] ?? null;
      },
      async getDeliveryOptions(checkoutId: string, buyerCity?: string): Promise<DeliveryOptionVM[]> {
        const client = requireClient("checkout.getDeliveryOptions");
        const { user } = await requireCurrentUser(client);
        const drafts = readCheckoutDrafts(user.id);
        const draft = drafts[checkoutId];
        if (!draft || draft.items.length === 0) return [];
        const first = draft.items[0];
        try {
          const preview = await client.query(api.orders.previewCheckout, {
            listingId: first.materialId as Id<"listings">,
            qty: first.quantity,
            buyerCity: buyerCity || user.city || draft.city,
            buyerProvince: inferProvinceFromCity(buyerCity || user.city || draft.city),
          });
          return preview.deliveryOptions.map((opt) => ({
            method: convexToFrontendDeliveryMethod(opt.method),
            label: opt.label,
            allowed: opt.available,
            fee: opt.feeIdr,
            reason: opt.reason ?? undefined,
            scheduleHint: opt.estimatedEta,
          }));
        } catch (err) {
          wrapConvexError(err);
        }
      },
      async listPaymentMethods(): Promise<PaymentMethodVM[]> {
        return PAYMENT_METHODS;
      },
    },
    orders: {
      async create(input: CreateOrderInput): Promise<OrderVM> {
        const client = requireClient("orders.create");
        const { token, user, rawProvince } = await requireCurrentUser(client);
        const drafts = readCheckoutDrafts(user.id);
        const draft = drafts[input.checkoutId];
        if (!draft || draft.items.length === 0) {
          throw new AppServiceError("NOT_FOUND", "Draf checkout tidak ditemukan atau sudah diproses.");
        }
        if (draft.items.length > 1) {
          throw new AppServiceError(
            "VALIDATION",
            "Checkout Mode Real memproses 1 jenis bahan per pesanan agar pembayaran dan pengembalian stok atomik. Silakan checkout item satu per satu.",
          );
        }

        const buyerCity = user.city || draft.city || "Surabaya";
        const buyerProvince = rawProvince || inferProvinceFromCity(buyerCity);
        const firstItem = draft.items[0];

        const created = await client
          .mutation(api.orders.createOrder, {
            sessionToken: token,
            requestId: `${input.requestId}-0`,
            listingId: firstItem.materialId as Id<"listings">,
            qty: firstItem.quantity,
            deliveryMethod: frontendToConvexDeliveryMethod(input.deliveryMethod),
            buyerProvince,
            buyerCity,
            shippingAddress: input.deliveryAddress,
            notes: input.pickupSchedule,
          })
          .catch(wrapConvexError);

        if ("ok" in created && created.ok === false) {
          throw new AppServiceError("CONFLICT", created.message);
        }

        // Remove only the successfully ordered item from local cart
        const remaining = readCartEntries(user.id).filter(
          (e) => e.materialId !== firstItem.materialId,
        );
        writeCartEntries(user.id, remaining);
        delete drafts[input.checkoutId];
        writeCheckoutDrafts(user.id, drafts);
        notifyChange();

        const detail = await client
          .query(api.orders.getOrderDetail, {
            sessionToken: token,
            orderId: created.orderId,
          })
          .catch(wrapConvexError);
        if (!detail) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan setelah dibuat.");
        return mapConvexOrderToVM(detail);
      },
      async simulatePayment(orderId: string): Promise<OrderVM> {
        const client = requireClient("orders.simulatePayment");
        const token = requireToken();
        const payRes = await client
          .mutation(api.orders.simulatePay, {
            sessionToken: token,
            orderId: orderId as Id<"orders">,
          })
          .catch(wrapConvexError);
        notifyChange();
        if ("ok" in payRes && payRes.ok === false) {
          throw new AppServiceError("CONFLICT", payRes.message);
        }
        const detail = await client
          .query(api.orders.getOrderDetail, {
            sessionToken: token,
            orderId: orderId as Id<"orders">,
          })
          .catch(wrapConvexError);
        if (!detail) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        return mapConvexOrderToVM(detail);
      },
      async getPaymentStatus(orderId: string): Promise<OrderVM> {
        const client = requireClient("orders.getPaymentStatus");
        const token = requireToken();
        const detail = await client
          .query(api.orders.getOrderDetail, {
            sessionToken: token,
            orderId: orderId as Id<"orders">,
          })
          .catch(wrapConvexError);
        if (!detail) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        return mapConvexOrderToVM(detail);
      },
      async listBuyer(statusFilter?: OrderStatus | "all"): Promise<Page<OrderVM>> {
        const client = requireClient("orders.listBuyer");
        const token = requireToken();
        const rows = await client
          .query(api.orders.listBuyerOrders, {
            sessionToken: token,
            status: frontendToConvexOrderStatus(statusFilter),
          })
          .catch(wrapConvexError);
        const items = rows.map((r) => mapConvexOrderToVM(r));
        return { items, nextCursor: null, total: items.length };
      },
      async getBuyerOrder(orderId: string): Promise<OrderVM | null> {
        const client = requireClient("orders.getBuyerOrder");
        const token = requireToken();
        const detail = await client
          .query(api.orders.getOrderDetail, {
            sessionToken: token,
            orderId: orderId as Id<"orders">,
          })
          .catch(() => null);
        return detail ? mapConvexOrderToVM(detail) : null;
      },
      async listSeller(statusFilter?: OrderStatus | "all"): Promise<Page<OrderVM>> {
        const client = requireClient("orders.listSeller");
        const token = requireToken();
        const rows = await client
          .query(api.orders.listSellerOrders, {
            sessionToken: token,
            status: frontendToConvexOrderStatus(statusFilter),
          })
          .catch(wrapConvexError);
        const items = rows.map((r) => mapConvexOrderToVM(r));
        return { items, nextCursor: null, total: items.length };
      },
      async getSellerOrder(orderId: string): Promise<OrderVM | null> {
        const client = requireClient("orders.getSellerOrder");
        const { token, user } = await requireCurrentUser(client);
        const detail = await client
          .query(api.orders.getOrderDetail, {
            sessionToken: token,
            orderId: orderId as Id<"orders">,
          })
          .catch(() => null);
        if (!detail) return null;
        if (detail.sellerId !== user.id && user.role !== "admin") return null;
        return mapConvexOrderToVM(detail);
      },
      async accept(orderId: string): Promise<OrderVM> {
        return this.markPreparing(orderId);
      },
      async reject(orderId: string, reason: string): Promise<OrderVM> {
        return this.cancel(orderId, reason);
      },
      async markPreparing(orderId: string): Promise<OrderVM> {
        const client = requireClient("orders.markPreparing");
        const token = requireToken();
        await client
          .mutation(api.orders.markPreparing, {
            sessionToken: token,
            orderId: orderId as Id<"orders">,
          })
          .catch(wrapConvexError);
        notifyChange();
        const detail = await client.query(api.orders.getOrderDetail, {
          sessionToken: token,
          orderId: orderId as Id<"orders">,
        });
        if (!detail) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        return mapConvexOrderToVM(detail);
      },
      async markReady(orderId: string): Promise<OrderVM> {
        const client = requireClient("orders.markReady");
        const token = requireToken();
        await client
          .mutation(api.orders.markReady, {
            sessionToken: token,
            orderId: orderId as Id<"orders">,
          })
          .catch(wrapConvexError);
        notifyChange();
        const detail = await client.query(api.orders.getOrderDetail, {
          sessionToken: token,
          orderId: orderId as Id<"orders">,
        });
        if (!detail) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        return mapConvexOrderToVM(detail);
      },
      async markHandedOver(orderId: string): Promise<OrderVM> {
        return this.markReady(orderId);
      },
      async confirmReceived(orderId: string): Promise<OrderVM> {
        const client = requireClient("orders.confirmReceived");
        const token = requireToken();
        await client
          .mutation(api.orders.confirmComplete, {
            sessionToken: token,
            orderId: orderId as Id<"orders">,
          })
          .catch(wrapConvexError);
        notifyChange();
        const detail = await client.query(api.orders.getOrderDetail, {
          sessionToken: token,
          orderId: orderId as Id<"orders">,
        });
        if (!detail) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        return mapConvexOrderToVM(detail);
      },
      async cancel(orderId: string, reason: string): Promise<OrderVM> {
        const client = requireClient("orders.cancel");
        const token = requireToken();
        await client
          .mutation(api.orders.cancelOrder, {
            sessionToken: token,
            orderId: orderId as Id<"orders">,
            reason,
          })
          .catch(wrapConvexError);
        notifyChange();
        const detail = await client.query(api.orders.getOrderDetail, {
          sessionToken: token,
          orderId: orderId as Id<"orders">,
        });
        if (!detail) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        return mapConvexOrderToVM(detail);
      },
    },
    favorites: {
      async listMine() {
        const client = requireClient("favorites.listMine");
        const token = requireToken();
        const rows = await client
          .query(api.favorites.listMine, { sessionToken: token })
          .catch(wrapConvexError);
        return rows.map((row) => ({
          materialId: row.listingId,
          available: row.available,
          material: row.listing
            ? mapConvexListingToMaterialVM({
                _id: row.listing._id,
                title: row.listing.title,
                category: row.listing.category,
                pricePerUnit: row.listing.pricePerUnit,
                unit: row.listing.unit,
                quantity: row.listing.stock,
                stock: row.listing.stock,
                city: row.listing.city,
                expiresAt: row.listing.expiresAt,
                status: row.listing.status,
                photoUrl: row.listing.photoUrl,
                purchasable: row.available,
              })
            : null,
        }));
      },
      async toggle(materialId: string) {
        const client = requireClient("favorites.toggle");
        const token = requireToken();
        const res = await client
          .mutation(api.favorites.toggle, {
            sessionToken: token,
            listingId: materialId as Id<"listings">,
          })
          .catch(wrapConvexError);
        notifyChange();
        return res;
      },
      async isFavorited(materialId: string) {
        const client = getClient();
        const token = getStoredRealSessionToken();
        if (!client || !token) return false;
        try {
          const res = await client.query(api.favorites.isFavorited, {
            sessionToken: token,
            listingId: materialId as Id<"listings">,
          });
          return res.favorited;
        } catch {
          return false;
        }
      },
    },
    notifications: {
      async listMine(): Promise<NotificationVM[]> {
        const client = getClient();
        const token = getStoredRealSessionToken();
        if (!client || !token) return [];
        try {
          const me = await client.query(api.auth.me, { sessionToken: token });
          if (!me) return [];
          const readIds = readNotifReadIds(me.user._id);
          const list: NotificationVM[] = [];

          if (!me.user.emailVerified) {
            list.push({
              id: `verify-email-${me.user._id}`,
              userId: me.user._id,
              title: "Verifikasi Alamat Email Anda",
              body: `Masukkan kode OTP 6 digit yang dikirim ke ${me.user.email} untuk mengaktifkan keamanan penuh akun.`,
              href: "/verifikasi-email",
              read: readIds.has(`verify-email-${me.user._id}`),
              createdAt: me.user.createdAt,
            });
          }

          if (me.user.role === "buyer" || me.user.role === "seller") {
            const buyerOrders = await client
              .query(api.orders.listBuyerOrders, { sessionToken: token })
              .catch(() => []);
            for (const order of buyerOrders.slice(0, 6)) {
              const id = `buyer-order-${order._id}-${order.status}`;
              list.push({
                id,
                userId: me.user._id,
                title: `Pesanan ${order.orderCode}: ${order.status.replace(/_/g, " ")}`,
                body: `${order.listingTitleSnapshot} (${order.qty} ${order.unitSnapshot})`,
                href: `/buyer/orders/${order._id}`,
                read: readIds.has(id),
                createdAt: order.completedAt ?? order.readyAt ?? order.paidAt ?? order.createdAt,
              });
            }
          }

          if (me.user.role === "seller") {
            const sellerOrders = await client
              .query(api.orders.listSellerOrders, { sessionToken: token })
              .catch(() => []);
            for (const order of sellerOrders.slice(0, 6)) {
              const id = `seller-order-${order._id}-${order.status}`;
              list.push({
                id,
                userId: me.user._id,
                title: `Pesanan Masuk ${order.orderCode}`,
                body: `${order.buyerInfo.name} memesan ${order.listingTitleSnapshot} (${order.qty} ${order.unitSnapshot})`,
                href: `/seller/orders/${order._id}`,
                read: readIds.has(id),
                createdAt: order.paidAt ?? order.createdAt,
              });
            }
          }

          return list.sort((a, b) => b.createdAt - a.createdAt);
        } catch {
          return [];
        }
      },
      async markRead(id: string) {
        const client = getClient();
        const token = getStoredRealSessionToken();
        if (!client || !token) return;
        const me = await client.query(api.auth.me, { sessionToken: token }).catch(() => null);
        if (!me) return;
        const readIds = readNotifReadIds(me.user._id);
        readIds.add(id);
        writeNotifReadIds(me.user._id, readIds);
        notifyChange();
      },
      async markAllRead() {
        const items = await this.listMine();
        if (items.length === 0) return;
        const userId = items[0].userId;
        const readIds = readNotifReadIds(userId);
        for (const item of items) readIds.add(item.id);
        writeNotifReadIds(userId, readIds);
        notifyChange();
      },
    },
    reports: {
      async create(input): Promise<ReportVM> {
        const client = requireClient("reports.create");
        const { token, user } = await requireCurrentUser(client);
        const targetType = input.targetType === "material" ? "listing" : input.targetType;
        const res = await client
          .mutation(api.reports.create, {
            sessionToken: token,
            targetType,
            targetId: input.targetId,
            targetLabel: input.targetLabel,
            reason: input.reason,
          })
          .catch(wrapConvexError);
        return {
          id: res.reportId,
          reporterId: user.id,
          reporterName: user.name,
          targetType: input.targetType,
          targetId: input.targetId,
          targetLabel: input.targetLabel,
          reason: input.reason,
          status: "open",
          createdAt: Date.now(),
        };
      },
    },
    admin: {
      async getDashboard(period: ImpactPeriod = "all"): Promise<AdminDashboardVM> {
        const client = requireClient("admin.getDashboard");
        const token = requireToken();
        const [dash, pending, users, impactRes] = await Promise.all([
          client.query(api.admin.getDashboard, { sessionToken: token }).catch(wrapConvexError),
          client.query(api.admin.listPendingQueue, { sessionToken: token }).catch(wrapConvexError),
          client.query(api.admin.listUsers, { sessionToken: token }).catch(wrapConvexError),
          client.query(api.impact.getPlatformImpact, { period }).catch(wrapConvexError),
        ]);

        const latestQueue = pending.slice(0, 6).map((item) =>
          mapConvexListingToMaterialVM({
            ...item,
            status: "menunggu_verifikasi",
            description: `${item.title} (${item.jenisBahan})`,
          }),
        );

        return {
          sellerCount: dash.counts.sellerCount ?? users.filter((u) => u.role === "seller").length,
          buyerCount: dash.counts.buyerCount ?? users.filter((u) => u.role === "buyer").length,
          pendingCount: dash.counts.pendingVerification,
          publishedCount: dash.counts.activeListings,
          rejectedCount: dash.counts.rejectedListings ?? 0,
          openReportsCount: dash.counts.openReports,
          impact: {
            completedOrderCount: impactRes.summary.completedOrdersCount,
            transferredKnownWeightKg: impactRes.summary.totalKgDiverted,
            ordersWithKnownWeight: Math.max(
              0,
              impactRes.summary.completedOrdersCount - impactRes.summary.nonKgOrdersCount,
            ),
            itemsWithUnknownWeight: impactRes.summary.nonKgOrdersCount,
            estimatedSellerRevenueIdr: impactRes.summary.estimatedSellerRevenueIdr,
            mode: impactRes.isSimulation ? "simulated" : "real",
            period,
            periodStart: null,
            periodEnd: Date.now(),
          },
          latestQueue,
        };
      },
      async listPendingMaterials(filters?: MaterialFilters): Promise<Page<MaterialVM>> {
        const client = requireClient("admin.listPendingMaterials");
        const token = requireToken();
        const rows = await client
          .query(api.admin.listPendingQueue, {
            sessionToken: token,
            category:
              filters?.category && filters.category !== "all" && filters.category !== "unknown"
                ? frontendToConvexCategory(filters.category)
                : undefined,
          })
          .catch(wrapConvexError);
        const mapped = rows.map((row) =>
          mapConvexListingToMaterialVM({
            ...row,
            status: "menunggu_verifikasi",
            description: `${row.title} (${row.jenisBahan})`,
          }),
        );
        return applyClientListingFilters(mapped, filters);
      },
      async getMaterialReview(id: string): Promise<MaterialVM | null> {
        const client = requireClient("admin.getMaterialReview");
        const token = requireToken();
        const res = await client
          .query(api.admin.getReviewDetail, {
            sessionToken: token,
            listingId: id as Id<"listings">,
          })
          .catch(() => null);
        if (!res) return null;
        return mapConvexListingToMaterialVM({
          ...res.listing,
          resolvedPhotoUrls: res.resolvedPhotoUrls,
          liveSafety: res.liveSafety,
          seller: {
            sellerId: res.listing.sellerId,
            businessName: res.sellerProfile?.businessName ?? res.seller?.name ?? "UMKM SABER",
            operationalHours: res.sellerProfile?.operationalHours,
            city: res.sellerProfile?.city ?? res.listing.city,
          },
        });
      },
      async saveReviewEvidence(input): Promise<MaterialVM> {
        const client = requireClient("admin.saveReviewEvidence");
        const token = requireToken();
        await client
          .mutation(api.admin.saveReviewNotes, {
            sessionToken: token,
            listingId: input.materialId as Id<"listings">,
            blacklistChecklist: mapFrontendBlacklistToConvex(input.blacklistChecklist),
            reviewNotes: input.notes,
          })
          .catch(wrapConvexError);
        notifyChange();
        const updated = await this.getMaterialReview(input.materialId);
        if (!updated) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        return {
          ...updated,
          reviewerBlacklistChecklist: input.blacklistChecklist,
          adminNote: input.notes ?? updated.adminNote,
        };
      },
      async approveMaterial(input): Promise<MaterialVM> {
        const client = requireClient("admin.approveMaterial");
        const token = requireToken();
        await client
          .mutation(api.admin.approveMaterial, {
            sessionToken: token,
            listingId: input.materialId as Id<"listings">,
            reason: input.notes || input.reason || "Memenuhi daftar periksa verifikasi SABER.",
          })
          .catch(wrapConvexError);
        notifyChange();
        const updated = await this.getMaterialReview(input.materialId);
        if (!updated) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        return updated;
      },
      async requestRevision(input): Promise<MaterialVM> {
        const client = requireClient("admin.requestRevision");
        const token = requireToken();
        await client
          .mutation(api.admin.requestRevision, {
            sessionToken: token,
            listingId: input.materialId as Id<"listings">,
            reason: input.reason || input.notes || "Mohon perbaiki kelengkapan informasi bahan.",
          })
          .catch(wrapConvexError);
        notifyChange();
        const updated = await this.getMaterialReview(input.materialId);
        if (!updated) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        return updated;
      },
      async rejectMaterial(input): Promise<MaterialVM> {
        const client = requireClient("admin.rejectMaterial");
        const token = requireToken();
        await client
          .mutation(api.admin.rejectMaterial, {
            sessionToken: token,
            listingId: input.materialId as Id<"listings">,
            reason: input.reason || input.notes || "Ditolak berdasarkan kebijakan keselamatan SABER.",
          })
          .catch(wrapConvexError);
        notifyChange();
        const updated = await this.getMaterialReview(input.materialId);
        if (!updated) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        return updated;
      },
      async listAllMaterials(filters?: MaterialFilters): Promise<Page<MaterialVM>> {
        const client = requireClient("admin.listAllMaterials");
        const token = requireToken();
        const rows = await client
          .query(api.admin.listAllMaterials, {
            sessionToken: token,
            status: frontendToConvexListingStatus(filters?.status),
            category:
              filters?.category && filters.category !== "all" && filters.category !== "unknown"
                ? frontendToConvexCategory(filters.category)
                : undefined,
            search: filters?.search,
          })
          .catch(wrapConvexError);
        const mapped = rows.map((r) => mapConvexListingToMaterialVM(r));
        return applyClientListingFilters(mapped, filters);
      },
      async deactivateMaterial(materialId: string, reason: string): Promise<MaterialVM> {
        const client = requireClient("admin.deactivateMaterial");
        const token = requireToken();
        await client
          .mutation(api.admin.deactivateMaterial, {
            sessionToken: token,
            listingId: materialId as Id<"listings">,
            reason,
          })
          .catch(wrapConvexError);
        notifyChange();
        const updated = await this.getMaterialReview(materialId);
        if (!updated) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        return updated;
      },
      async listUsers(roleFilter?: Role | "all"): Promise<Page<UserVM>> {
        const client = requireClient("admin.listUsers");
        const token = requireToken();
        const rows = await client
          .query(api.admin.listUsers, {
            sessionToken: token,
            role: roleFilter && roleFilter !== "all" ? roleFilter : undefined,
          })
          .catch(wrapConvexError);
        const items = rows.map((u) => mapConvexUserToVM(u, null));
        return { items, nextCursor: null, total: items.length };
      },
      async getUserDetail(userId: string): Promise<UserVM | null> {
        const client = requireClient("admin.getUserDetail");
        const token = requireToken();
        const res = await client
          .query(api.admin.getUserDetail, {
            sessionToken: token,
            userId: userId as Id<"users">,
          })
          .catch(() => null);
        return res ? mapConvexUserToVM(res.user, res.sellerProfile) : null;
      },
      async updateUserStatus(userId: string, status: "active" | "suspended", reason: string): Promise<UserVM> {
        const client = requireClient("admin.updateUserStatus");
        const token = requireToken();
        await client
          .mutation(api.admin.updateUserStatus, {
            sessionToken: token,
            userId: userId as Id<"users">,
            status,
            reason,
          })
          .catch(wrapConvexError);
        notifyChange();
        const updated = await this.getUserDetail(userId);
        if (!updated) throw new AppServiceError("NOT_FOUND", "Pengguna tidak ditemukan.");
        return updated;
      },
      async listOrders(statusFilter?: OrderStatus | "all"): Promise<Page<OrderVM>> {
        const client = requireClient("admin.listOrders");
        const token = requireToken();
        const rows = await client
          .query(api.admin.listAllOrders, {
            sessionToken: token,
            status: frontendToConvexOrderStatus(statusFilter),
          })
          .catch(wrapConvexError);
        const items = rows.map((r) => mapConvexOrderToVM(r));
        return { items, nextCursor: null, total: items.length };
      },
      async listReports(statusFilter?: "all" | "open" | "resolved" | "dismissed"): Promise<Page<ReportVM>> {
        const client = requireClient("admin.listReports");
        const token = requireToken();
        const convexStatus =
          statusFilter === "open"
            ? "terbuka"
            : statusFilter === "resolved"
              ? "selesai"
              : statusFilter === "dismissed"
                ? "ditolak"
                : undefined;
        const rows = await client
          .query(api.reports.listAll, {
            sessionToken: token,
            status: convexStatus,
          })
          .catch(wrapConvexError);
        const items: ReportVM[] = rows.map((r) => ({
          id: r._id,
          reporterId: r.reporterId,
          reporterName: r.reporterName,
          targetType: r.targetType === "listing" ? "material" : r.targetType,
          targetId: r.targetId,
          targetLabel: r.targetLabel,
          reason: r.reason,
          status:
            r.status === "terbuka"
              ? "open"
              : r.status === "selesai"
                ? "resolved"
                : "dismissed",
          resolutionNote: r.resolutionNote,
          createdAt: r.createdAt,
          resolvedAt: r.resolvedAt,
        }));
        return { items, nextCursor: null, total: items.length };
      },
      async resolveReport(reportId, status, resolutionNote): Promise<ReportVM> {
        const client = requireClient("admin.resolveReport");
        const token = requireToken();
        const convexStatus = status === "resolved" ? "selesai" : "ditolak";
        await client
          .mutation(api.reports.resolve, {
            sessionToken: token,
            reportId: reportId as Id<"reports">,
            status: convexStatus,
            resolutionNote,
          })
          .catch(wrapConvexError);
        notifyChange();
        const list = await this.listReports("all");
        const found = list.items.find((r) => r.id === reportId);
        if (!found) throw new AppServiceError("NOT_FOUND", "Laporan tidak ditemukan.");
        return found;
      },
      async getPolicies() {
        return {
          safetyPolicyVersion: materialSafetyPolicy.version,
          suitabilityRulesetVersion: suitabilityRules.version,
          upcyclingRulesetVersion: recommendationRulesVersion,
          knowledgeBaseVersion,
          activeServerPolicyVersion: "saber-policy-2026-v1",
          activationEnabled: true,
          notes:
            "Kebijakan keselamatan material SABER aktif pada Convex Cloud backend dan diterapkan pada setiap verifikasi admin.",
        };
      },
      async listAuditLogs(entityId?: string): Promise<Page<AuditLogVM>> {
        const client = requireClient("admin.listAuditLogs");
        const token = requireToken();
        const rows = await client
          .query(api.admin.listAuditLogs, {
            sessionToken: token,
            targetId: entityId,
            limit: 50,
          })
          .catch(wrapConvexError);
        const items: AuditLogVM[] = rows.map((log) => ({
          id: log._id,
          actorId: log.adminId,
          actorName: log.adminName,
          actorRole: "admin",
          action: log.decision,
          entityType: log.targetType === "listing" ? "material" : log.targetType,
          entityId: log.targetId,
          reason: log.reason,
          createdAt: log.createdAt,
        }));
        return { items, nextCursor: null, total: items.length };
      },
    },
  };
}
