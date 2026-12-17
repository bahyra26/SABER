import type { UpcyclingChatImage, UpcyclingMaterialContext } from "../ai/upcycling-chat";
import { detectImageMagicMime } from "./ai-route-guard";
import { categoryLabels, deliveryMethodLabels, materialCharacteristicsLabels } from "../utils/format";
import type { Category, DeliveryMethod, MaterialCharacteristics, MaterialVM } from "../../types/domain";

const SABER_TO_UI_CATEGORY: Record<string, Category> = {
  organik: "organic",
  kain: "textile",
  kayu: "wood",
  kardus: "paper",
  plastik: "plastic",
};

const SABER_TO_UI_CHAR: Record<string, MaterialCharacteristics> = {
  cepat_rusak: "perishable",
  kering_tahan_lama: "dry_durable",
};

const SABER_TO_UI_STATUS: Record<string, MaterialVM["status"]> = {
  terbit: "published",
  habis: "sold_out",
  kedaluwarsa: "expired",
};

const SABER_TO_UI_DELIVERY: Record<string, DeliveryMethod> = {
  pickup: "pickup",
  kurir_lokal: "local_courier",
  kurir_instan: "instant_local",
  kurir_sameday: "same_day_local",
  ekspedisi_antarkota: "intercity_expedition",
};

export function isTrustedListingPhotoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host.endsWith(".convex.cloud") || host.endsWith(".convex.site");
  } catch {
    return false;
  }
}

export function validateClientChatImages(rawImages: UpcyclingChatImage[]): UpcyclingChatImage[] {
  const verified: UpcyclingChatImage[] = [];
  for (const img of rawImages.slice(0, 2)) {
    try {
      const bytes = Buffer.from(img.data, "base64");
      if (bytes.byteLength <= 0 || bytes.byteLength > 4 * 1024 * 1024) continue;
      const detectedMime = detectImageMagicMime(bytes);
      if (!detectedMime) continue;
      verified.push({ mimeType: detectedMime, data: img.data });
    } catch {
      continue;
    }
  }
  return verified;
}

export type AuthoritativeConvexListingDetail = {
  _id: string;
  title: string;
  category: string;
  categoryLabel: string;
  jenisBahan?: string;
  description: string;
  condition?: string;
  conditionNote?: string | null;
  characteristic: string;
  stock: number;
  unit: string;
  pricePerUnit: number;
  minOrder: number;
  city: string;
  deliveryMethods?: string[];
  seller?: { businessName?: string };
  purchasable: boolean;
  status: string;
  declaredFreeOfProhibited: boolean;
  safetyDecision?: "lolos_awal" | "tinjau_prioritas" | "diblokir";
  flags?: string[];
  upcycling?: {
    ide?: Array<{
      nama_produk: string;
      tingkat_kesulitan: string;
      alat_atau_proses: string[];
    }>;
  };
};

export function buildAuthoritativeConvexMaterial(
  detail: AuthoritativeConvexListingDetail,
): UpcyclingMaterialContext {
  const uiCategory: Category = SABER_TO_UI_CATEGORY[detail.category] ?? "unknown";
  const uiChar: MaterialCharacteristics = SABER_TO_UI_CHAR[detail.characteristic] ?? "unknown";
  const uiDeliveries: DeliveryMethod[] = Array.from(
    new Set(
      (detail.deliveryMethods ?? [])
        .map((m) => SABER_TO_UI_DELIVERY[m])
        .filter((m): m is DeliveryMethod => Boolean(m)),
    ),
  );
  const isBlocked =
    detail.safetyDecision === "diblokir" || !detail.declaredFreeOfProhibited;
  const isReview = !isBlocked && detail.safetyDecision === "tinjau_prioritas";
  const status: MaterialVM["status"] = SABER_TO_UI_STATUS[detail.status] ?? "published";

  return {
    id: String(detail._id),
    name: detail.title,
    category: uiCategory,
    categoryLabel: categoryLabels[uiCategory] ?? detail.categoryLabel,
    ...(detail.jenisBahan ? { subtype: detail.jenisBahan } : {}),
    description: detail.description,
    conditionNote: detail.conditionNote ?? detail.condition ?? "",
    characteristics: uiChar,
    characteristicsLabel: materialCharacteristicsLabels[uiChar] ?? uiChar,
    quantity: detail.stock,
    unit: detail.unit,
    pricePerUnit: detail.pricePerUnit,
    minimumOrder: Math.max(1, detail.minOrder),
    city: detail.city,
    deliveryMethods: uiDeliveries,
    deliveryMethodLabels: uiDeliveries.map((m) => deliveryMethodLabels[m] ?? m),
    sellerName: detail.seller?.businessName || "UMKM SABER",
    canPurchase: !isBlocked && detail.purchasable,
    status,
    recommendationMode: isBlocked ? "blocked" : isReview ? "review_only" : "ordinary",
    safetyStatus: isBlocked
      ? "blocked"
      : isReview
        ? "needs_review"
        : "no_known_policy_trigger",
    safetyConcerns: isBlocked
      ? ["Material diblokir oleh kebijakan keselamatan SABER atau belum memenuhi deklarasi bebas B3."]
      : isReview
        ? ["Material memerlukan verifikasi kondisi tambahan sebelum pengolahan."]
        : [],
    requiredInformation: [],
    baselineIdeas: isBlocked
      ? []
      : (detail.upcycling?.ide ?? []).slice(0, 5).map((idea) => ({
          productName: idea.nama_produk,
          eligibility: "eligible",
          difficulty: idea.tingkat_kesulitan,
          tools: idea.alat_atau_proses,
          additionalMaterials: [],
        })),
  };
}
