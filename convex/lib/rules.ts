import {
  materialFromReports,
  recommendUpcycling,
} from "../../src/lib/ai";
import type { MaterialCategory as LegacyCategory } from "../../src/lib/materials";
import { assessClassification, type ClassificationEvidence } from "../../src/lib/ai/classification-policy";
import { resolveShippingDistanceKm, type DistanceSource } from "./geo";

export const SABER_POLICY_VERSION = "saber-policy-v1";
export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;
export const PAYMENT_TIMEOUT_MS = 30 * 60 * 1000; // 30 menit
export const AUTO_COMPLETE_READY_MS = 48 * HOUR_MS; // 48 jam

export type SaberCategory = "organik" | "kain" | "kayu" | "kardus" | "plastik";
export type AiDetectedCategory = SaberCategory | "tidak_dikenali";
export type MaterialCharacteristic = "cepat_rusak" | "kering_tahan_lama";
export type MaterialCondition =
  | "segar"
  | "kering"
  | "lembap"
  | "basah"
  | "tampak_busuk"
  | "tidak_jelas";
export type MaterialCleanliness = "bersih" | "ada_noda" | "kotor_berat" | "tidak_jelas";
export type HazardFlag =
  | "kemasan_b3"
  | "limbah_medis"
  | "pembusukan_atau_jamur_berat"
  | "benda_tajam_atau_logam"
  | "bekas_kemasan_berbahaya"
  | "barang_ilegal"
  | "tidak_ada";
export type AiConfidenceLevel = "rendah" | "sedang" | "tinggi";
export type DeliveryMethod = "pickup" | "kurir_lokal" | "ekspedisi_antarkota";
export type SaberListingStatus =
  | "draf"
  | "menunggu_analisis"
  | "menunggu_verifikasi"
  | "terbit"
  | "perlu_revisi"
  | "ditolak"
  | "habis"
  | "kedaluwarsa"
  | "ditarik";
export type OrderStatus =
  | "dibuat"
  | "dibayar"
  | "disiapkan"
  | "siap"
  | "selesai"
  | "dibatalkan"
  | "kedaluwarsa_bayar";
export type SafetyDecision = "lolos_awal" | "tinjau_prioritas" | "diblokir";
export type BlacklistSignal = "tidak_ada" | "diduga_atau_belum_jelas" | "ada";

export type BlacklistKey = Exclude<HazardFlag, "tidak_ada">;
export type BlacklistChecklist = Partial<Record<BlacklistKey, BlacklistSignal>>;

export interface CategoryRule {
  id: SaberCategory;
  label: string;
  characteristic: MaterialCharacteristic;
  defaultTtlHours: number;
  ttlHourOptions: readonly number[];
  allowedDeliveryMethods: readonly DeliveryMethod[];
  sameCityOnlyDelivery: boolean;
  defaultUnits: readonly string[];
  safetyGuidance: string;
  nonConsumptionOnly: boolean;
}

export const CATEGORY_RULES: Record<SaberCategory, CategoryRule> = {
  organik: {
    id: "organik",
    label: "Organik",
    characteristic: "cepat_rusak",
    defaultTtlHours: 48,
    ttlHourOptions: [24, 48],
    allowedDeliveryMethods: ["pickup", "kurir_lokal"],
    sameCityOnlyDelivery: true,
    defaultUnits: ["kg", "karung"],
    safetyGuidance:
      "Bukan untuk konsumsi manusia/hewan langsung. Wajib cantumkan waktu bahan dihasilkan; hanya pickup atau kurir lokal satu kota.",
    nonConsumptionOnly: true,
  },
  kain: {
    id: "kain",
    label: "Kain & Tekstil",
    characteristic: "kering_tahan_lama",
    defaultTtlHours: 336, // 14 hari
    ttlHourOptions: [168, 336],
    allowedDeliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    sameCityOnlyDelivery: false,
    defaultUnits: ["kg", "karung", "meter", "ikat"],
    safetyGuidance:
      "Pastikan bebas oli berat, residu kimia berbahaya, dan benda tajam seperti jarum/peniti tersembunyi.",
    nonConsumptionOnly: false,
  },
  kayu: {
    id: "kayu",
    label: "Kayu & Mebel",
    characteristic: "kering_tahan_lama",
    defaultTtlHours: 336,
    ttlHourOptions: [168, 336],
    allowedDeliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    sameCityOnlyDelivery: false,
    defaultUnits: ["kg", "ikat", "pcs", "karung"],
    safetyGuidance:
      "Pisahkan paku, sekrup, atau serpihan logam tajam. Cantumkan jika kayu pernah dilapisi cat/pernis kimia.",
    nonConsumptionOnly: false,
  },
  kardus: {
    id: "kardus",
    label: "Kardus & Kertas",
    characteristic: "kering_tahan_lama",
    defaultTtlHours: 336,
    ttlHourOptions: [168, 336],
    allowedDeliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    sameCityOnlyDelivery: false,
    defaultUnits: ["kg", "lembar", "ikat"],
    safetyGuidance:
      "Pastikan kering, tidak berjamur berat, dan bukan bekas kemasan bahan kimia atau B3.",
    nonConsumptionOnly: false,
  },
  plastik: {
    id: "plastik",
    label: "Plastik",
    characteristic: "kering_tahan_lama",
    defaultTtlHours: 336,
    ttlHourOptions: [168, 336],
    allowedDeliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    sameCityOnlyDelivery: false,
    defaultUnits: ["kg", "karung", "pcs"],
    safetyGuidance:
      "DILARANG bekas kemasan B3, pestisida, oli, atau limbah medis. Tidak disarankan untuk wadah kontak makanan langsung.",
    nonConsumptionOnly: true,
  },
};

export const PROHIBITED_MATERIALS: readonly {
  key: BlacklistKey;
  title: string;
  description: string;
}[] = [
  {
    key: "kemasan_b3",
    title: "Bahan kimia berbahaya / B3",
    description: "Cat kimia, pelarut, tiner, oli, cairan industri, atau residu beracun.",
  },
  {
    key: "limbah_medis",
    title: "Limbah medis",
    description: "Jarum suntik, selang infus, masker/perban bekas, botol obat/cairan klinik.",
  },
  {
    key: "pembusukan_atau_jamur_berat",
    title: "Bahan busuk berat atau berjamur",
    description: "Bahan organik atau basah yang sudah membusuk berat, berlendir, atau berjamur luas.",
  },
  {
    key: "benda_tajam_atau_logam",
    title: "Benda tajam atau logam berbahaya tak terpisah",
    description: "Paku berkarat, pecahan kaca, silet, atau serpihan logam tajam tercampur di dalam bahan.",
  },
  {
    key: "bekas_kemasan_berbahaya",
    title: "Bekas kemasan bahan berbahaya",
    description: "Botol, jeriken, kaleng, atau kardus eks pestisida, bahan kimia industri, atau B3.",
  },
  {
    key: "barang_ilegal",
    title: "Bahan terlarang menurut hukum Indonesia",
    description: "Material atau barang yang perdagangannya melanggar hukum di Indonesia.",
  },
];

export const MANDATORY_SELLER_DECLARATION =
  "Saya menyatakan bahwa bahan sisa yang diunggah bukan termasuk bahan terlarang (bebas B3, limbah medis, busuk berat, benda tajam tak terpisah, dan bekas kemasan berbahaya) sesuai aturan SABER.";

export function normalizeLocationText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^(kota|kabupaten|kab\.)\s+/i, "")
    .replace(/\s+/g, " ");
}

export function isSameCity(cityA: string, cityB: string): boolean {
  const a = normalizeLocationText(cityA);
  const b = normalizeLocationText(cityB);
  return a.length > 0 && a === b;
}

const UNKNOWN_PROVINCE_VALUES = new Set(["", "indonesia", "lainnya", "unknown", "-"]);

export function isSameProvince(provA?: string, provB?: string): boolean {
  if (!provA || !provB) return false;
  const a = provA.trim().toLowerCase();
  const b = provB.trim().toLowerCase();
  if (UNKNOWN_PROVINCE_VALUES.has(a) || UNKNOWN_PROVINCE_VALUES.has(b)) {
    return false;
  }
  return a === b;
}

export function resolveCategoryTtlHours(
  category: SaberCategory,
  requestedHours?: number,
): number {
  const rule = CATEGORY_RULES[category];
  if (
    requestedHours !== undefined &&
    rule.ttlHourOptions.includes(requestedHours)
  ) {
    return requestedHours;
  }
  return rule.defaultTtlHours;
}

export function sanitizeDeliveryMethods(
  category: SaberCategory,
  requested?: readonly DeliveryMethod[],
): DeliveryMethod[] {
  const allowed = CATEGORY_RULES[category].allowedDeliveryMethods;
  if (!requested || requested.length === 0) {
    return [...allowed];
  }
  const filtered = requested.filter((method) => allowed.includes(method));
  return filtered.length > 0 ? Array.from(new Set(filtered)) : ["pickup"];
}

export interface ShippingOptionPreview {
  method: DeliveryMethod;
  label: string;
  available: boolean;
  feeIdr: number;
  estimatedEta: string;
  distanceKm: number;
  distanceSource: DistanceSource;
  reason?: string;
}

function roundToThousandIdr(amount: number): number {
  return Math.max(0, Math.round(amount / 1_000) * 1_000);
}

export function computeDeliveryOptions(input: {
  category: SaberCategory;
  allowedMethods: readonly DeliveryMethod[];
  sellerCity: string;
  sellerProvince: string;
  sellerDistrict?: string;
  sellerLat?: number;
  sellerLng?: number;
  buyerCity?: string;
  buyerProvince?: string;
  buyerDistrict?: string;
  buyerLat?: number;
  buyerLng?: number;
  qty: number;
  unit: string;
  localShippingFeeIdr?: number;
  intercityShippingFeeIdr?: number;
  estimatedDistanceKm?: number;
}): ShippingOptionPreview[] {
  const rule = CATEGORY_RULES[input.category];
  const sameCity = input.buyerCity
    ? isSameCity(input.sellerCity, input.buyerCity)
    : true;
  const sameProv = isSameProvince(input.sellerProvince, input.buyerProvince);

  const { distanceKm, source: distanceSource } = resolveShippingDistanceKm({
    sellerLat: input.sellerLat,
    sellerLng: input.sellerLng,
    buyerLat: input.buyerLat,
    buyerLng: input.buyerLng,
    sellerDistrict: input.sellerDistrict,
    sellerCity: input.sellerCity,
    sellerProvince: input.sellerProvince,
    buyerDistrict: input.buyerDistrict,
    buyerCity: input.buyerCity,
    buyerProvince: input.buyerProvince,
    sameCity,
    sameProvince: sameProv,
    manualDistanceKm: input.estimatedDistanceKm,
  });

  const weightKg = toKilograms(input.qty, input.unit) ?? Math.max(1, input.qty);
  const weightBracket = Math.max(1, Math.ceil(weightKg / 5));

  // Distance-based shipping: base fare + (distanceKm * perKmRate) * weightFactor
  const localBase = input.localShippingFeeIdr ?? 10_000;
  const localWeightFactor = 1 + (weightBracket - 1) * 0.25;
  const localFeeIdr = roundToThousandIdr(
    localBase + Math.max(1, distanceKm) * 2_000 * localWeightFactor,
  );

  const intercityBase = input.intercityShippingFeeIdr ?? 15_000;
  const intercityWeightFactor = 1 + (weightBracket - 1) * 0.35;
  const intercityFeeIdr = roundToThousandIdr(
    intercityBase + Math.max(5, distanceKm) * 80 * intercityWeightFactor,
  );

  const options: ShippingOptionPreview[] = [];

  if (input.allowedMethods.includes("pickup")) {
    options.push({
      method: "pickup",
      label: `Ambil Langsung (Pickup di ${input.sellerCity})`,
      available: true,
      feeIdr: 0,
      estimatedEta: "Sesuai jam operasional penjual",
      distanceKm,
      distanceSource,
      reason:
        !sameCity && input.buyerCity
          ? `Lokasi ambil berada di ${input.sellerCity} (±${distanceKm} km dari lokasi Anda).`
          : undefined,
    });
  }

  if (input.allowedMethods.includes("kurir_lokal")) {
    const exceedsPerishableRadius =
      rule.sameCityOnlyDelivery && distanceKm > 15;
    const canLocal = (!input.buyerCity || sameCity) && !exceedsPerishableRadius;
    options.push({
      method: "kurir_lokal",
      label: rule.sameCityOnlyDelivery
        ? `Kurir Lokal Same-Day (±${distanceKm} km)`
        : `Kurir Lokal Satu Kota (±${distanceKm} km)`,
      available: canLocal,
      feeIdr: localFeeIdr,
      estimatedEta: rule.sameCityOnlyDelivery ? "2–6 jam (hari yang sama)" : "Hari yang sama / H+1",
      distanceKm,
      distanceSource,
      reason: canLocal
        ? undefined
        : exceedsPerishableRadius
          ? `Jarak (±${distanceKm} km) melebihi batas 15 km untuk bahan organik cepat rusak. Gunakan Ambil Langsung (Pickup).`
          : `Kurir lokal hanya tersedia untuk pembeli di kota ${input.sellerCity}.`,
    });
  }

  if (
    !rule.sameCityOnlyDelivery &&
    input.allowedMethods.includes("ekspedisi_antarkota")
  ) {
    const intercityEta =
      distanceKm <= 150
        ? "1–2 hari kerja (estimasi)"
        : distanceKm <= 600
          ? "2–3 hari kerja (estimasi)"
          : "3–5 hari kerja (estimasi)";
    options.push({
      method: "ekspedisi_antarkota",
      label: `Ekspedisi Antarkota (±${distanceKm} km)`,
      available: true,
      feeIdr: intercityFeeIdr,
      estimatedEta: intercityEta,
      distanceKm,
      distanceSource,
    });
  } else if (rule.sameCityOnlyDelivery) {
    options.push({
      method: "ekspedisi_antarkota",
      label: "Ekspedisi Antarkota",
      available: false,
      feeIdr: 0,
      estimatedEta: "-",
      distanceKm,
      distanceSource,
      reason:
        "Bahan organik cepat rusak tidak mendukung pengiriman antarkota demi menjaga kesegaran dan keamanan.",
    });
  }

  return options;
}

export interface SafetyEvaluation {
  decision: SafetyDecision;
  flags: string[];
  reasons: string[];
  canAutoApprove: boolean;
}

export function evaluateListingSafety(input: {
  category: SaberCategory;
  condition: MaterialCondition;
  cleanliness: MaterialCleanliness;
  generatedAt?: number;
  now?: number;
  declaredFreeOfProhibited: boolean;
  blacklistChecklist?: BlacklistChecklist;
  aiResult?: {
    kategori_material?: AiDetectedCategory;
    tanda_bahaya: readonly HazardFlag[];
    bukan_bahan_sisa: boolean;
    keyakinan: AiConfidenceLevel;
  } | null;
  clientOnnxAnalysis?: ClassificationEvidence;
}): SafetyEvaluation {
  const now = input.now ?? Date.now();
  const flags = new Set<string>();
  const reasons: string[] = [];
  let blocked = false;
  let priorityReview = false;

  if (!input.declaredFreeOfProhibited) {
    flags.add("belum_deklarasi_bebas_terlarang");
    reasons.push("Penjual belum mencentang pernyataan bahan bebas bahan terlarang.");
    priorityReview = true;
  }

  if (input.category === "organik") {
    if (!input.generatedAt) {
      flags.add("waktu_dihasilkan_kosong");
      reasons.push("Bahan organik wajib mencantumkan waktu bahan dihasilkan.");
      priorityReview = true;
    } else if (input.generatedAt > now + 5 * 60_000) {
      flags.add("waktu_dihasilkan_tidak_valid");
      reasons.push("Waktu bahan dihasilkan berada di masa depan; perlu pemeriksaan admin.");
      priorityReview = true;
    } else if (now - input.generatedAt > 24 * HOUR_MS) {
      flags.add("organik_lebih_dari_24_jam");
      reasons.push("Bahan organik dihasilkan lebih dari 24 jam lalu; perlu pengecekan kesegaran.");
      priorityReview = true;
    }
  } else if (input.generatedAt && input.generatedAt > now + 5 * 60_000) {
    flags.add("waktu_dihasilkan_tidak_valid");
    reasons.push("Waktu bahan dihasilkan berada di masa depan; perlu pemeriksaan admin.");
    priorityReview = true;
  }

  if (input.condition === "tampak_busuk") {
    flags.add("pembusukan_atau_jamur_berat");
    reasons.push("Kondisi bahan tercatat tampak busuk/berjamur berat.");
    blocked = true;
  }

  if (input.cleanliness === "kotor_berat") {
    flags.add("kebersihan_kotor_berat");
    reasons.push("Bahan berkondisi kotor berat; perlu peninjauan kelayakan admin.");
    priorityReview = true;
  }

  const checklist = input.blacklistChecklist ?? {};
  for (const item of PROHIBITED_MATERIALS) {
    const signal = checklist[item.key];
    if (signal === "ada") {
      flags.add(item.key);
      reasons.push(`Terdeteksi daftar terlarang: ${item.title}.`);
      blocked = true;
    } else if (signal === "diduga_atau_belum_jelas" || signal === undefined) {
      flags.add(`perlu_cek_${item.key}`);
      reasons.push(`Status ${item.title.toLowerCase()} belum jelas dan perlu diverifikasi admin.`);
      priorityReview = true;
    }
  }

  if (input.aiResult) {
    if (input.aiResult.kategori_material === "tidak_dikenali") {
      flags.add("ai_kategori_tidak_dikenali");
      reasons.push("Kategori belum dikenali; admin perlu memeriksa apakah bahan termasuk kriteria platform.");
      priorityReview = true;
    }
    const activeHazards = input.aiResult.tanda_bahaya.filter((h) => h !== "tidak_ada");
    for (const h of activeHazards) {
      flags.add(`ai_${h}`);
      reasons.push(`Penyaring AI menandai potensi bahaya: ${h.replace(/_/g, " ")}.`);
      priorityReview = true;
    }
    if (input.aiResult.bukan_bahan_sisa) {
      flags.add("ai_bukan_bahan_sisa");
      reasons.push("Foto terindikasi tidak relevan atau bukan bahan sisa produksi.");
      priorityReview = true;
    }
    if (input.aiResult.keyakinan === "rendah") {
      flags.add("ai_keyakinan_rendah");
      reasons.push("Tingkat keyakinan AI rendah; wajib tinjau prioritas oleh admin.");
      priorityReview = true;
    }
  }

  if (input.clientOnnxAnalysis && assessClassification(input.clientOnnxAnalysis).status === "needs_review") {
    flags.add("onnx_perlu_pemeriksaan");
    reasons.push("Hasil model lokal belum cukup pasti atau datanya tidak lengkap; perlu pemeriksaan manual.");
    priorityReview = true;
  }

  const decision: SafetyDecision = blocked
    ? "diblokir"
    : priorityReview
      ? "tinjau_prioritas"
      : "lolos_awal";

  return {
    decision,
    flags: Array.from(flags),
    reasons,
    canAutoApprove: false, // SABER rule: human admin always makes the final decision
  };
}

export const LISTING_TRANSITIONS: Record<SaberListingStatus, readonly SaberListingStatus[]> = {
  draf: ["menunggu_analisis", "menunggu_verifikasi", "ditarik"],
  menunggu_analisis: ["menunggu_verifikasi", "draf"],
  menunggu_verifikasi: ["terbit", "perlu_revisi", "ditolak", "ditarik"],
  terbit: ["menunggu_verifikasi", "habis", "kedaluwarsa", "ditarik", "ditolak"],
  perlu_revisi: ["menunggu_analisis", "menunggu_verifikasi", "draf", "ditarik"],
  ditolak: ["draf", "menunggu_verifikasi"],
  habis: ["terbit", "kedaluwarsa", "ditarik"], // can return to terbit if unpaid order cancels and restores stock
  kedaluwarsa: [],
  ditarik: ["draf"],
};

export function canTransitionListing(
  from: SaberListingStatus,
  to: SaberListingStatus,
): boolean {
  return LISTING_TRANSITIONS[from].includes(to);
}

export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  dibuat: ["dibayar", "dibatalkan", "kedaluwarsa_bayar"],
  dibayar: ["disiapkan", "dibatalkan"],
  disiapkan: ["siap", "dibatalkan"],
  siap: ["selesai"],
  selesai: [],
  dibatalkan: [],
  kedaluwarsa_bayar: [],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export function shouldRevealSellerContact(status: OrderStatus): boolean {
  return (
    status === "dibayar" ||
    status === "disiapkan" ||
    status === "siap" ||
    status === "selesai"
  );
}

export function isListingPubliclyActive(
  listing: {
    status: SaberListingStatus;
    stock: number;
    expiresAt?: number;
    safetyDecision?: SafetyDecision;
  },
  now = Date.now(),
): boolean {
  return (
    listing.status === "terbit" &&
    listing.safetyDecision !== "diblokir" &&
    listing.stock > 0 &&
    (listing.expiresAt === undefined || listing.expiresAt > now)
  );
}

export function isWeightUnit(unit: string): boolean {
  const u = unit.trim().toLowerCase();
  return (
    u === "kg" ||
    u === "kgs" ||
    u === "kilogram" ||
    u === "g" ||
    u === "gr" ||
    u === "gram" ||
    u === "ton" ||
    u === "kwintal" ||
    u === "kuintal"
  );
}

export function toKilograms(quantity: number, unit: string): number | null {
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  const u = unit.trim().toLowerCase();
  if (u === "kg" || u === "kgs" || u === "kilogram") return quantity;
  if (u === "g" || u === "gr" || u === "gram") return quantity / 1000;
  if (u === "ton") return quantity * 1000;
  if (u === "kwintal" || u === "kuintal") return quantity * 100;
  // Non-weight units (pcs, lembar, meter, ikat, karung) are NOT imputed into kg
  return null;
}

/**
 * Conservative kg CO2e avoided per 1 kg of material diverted from landfill / virgin replacement
 * (aligned with IPCC / EPA WARM waste-diversion reference baselines).
 */
export const CO2_EMISSION_FACTORS_KG_PER_KG: Record<SaberCategory, number> = {
  organik: 0.9,
  kain: 3.6,
  kayu: 1.6,
  kardus: 1.2,
  plastik: 2.0,
};

export function estimateCo2SavedKg(category: SaberCategory, kg: number): number {
  if (!Number.isFinite(kg) || kg <= 0) return 0;
  return Number((kg * CO2_EMISSION_FACTORS_KG_PER_KG[category]).toFixed(2));
}

export function mapLegacyCategoryToSaber(
  legacy?: LegacyCategory,
): AiDetectedCategory {
  switch (legacy) {
    case "organic":
      return "organik";
    case "plastic":
      return "plastik";
    case "textile":
      return "kain";
    case "wood":
      return "kayu";
    case "paper":
      return "kardus";
    default:
      return "tidak_dikenali";
  }
}

export function mapSaberCategoryToLegacy(
  category: SaberCategory,
): LegacyCategory | null {
  switch (category) {
    case "organik":
      return "organic";
    case "plastik":
      return "plastic";
    case "kain":
      return "textile";
    case "kayu":
      return "wood";
    case "kardus":
      return "paper";
  }
}

export interface SanitizedAiClassifierOutput {
  kategori_material: AiDetectedCategory;
  jenis_bahan: string;
  kondisi: MaterialCondition;
  kebersihan: MaterialCleanliness;
  tanda_bahaya: HazardFlag[];
  bukan_bahan_sisa: boolean;
  keyakinan: AiConfidenceLevel;
  alasan: string;
  pertanyaan_lanjutan: string[];
}

const VALID_CATEGORIES = new Set<string>([
  "organik",
  "kain",
  "kayu",
  "kardus",
  "plastik",
  "tidak_dikenali",
]);
const VALID_CONDITIONS = new Set<string>([
  "segar",
  "kering",
  "lembap",
  "basah",
  "tampak_busuk",
  "tidak_jelas",
]);
const VALID_CLEANLINESS = new Set<string>([
  "bersih",
  "ada_noda",
  "kotor_berat",
  "tidak_jelas",
]);
const VALID_HAZARDS = new Set<string>([
  "kemasan_b3",
  "limbah_medis",
  "pembusukan_atau_jamur_berat",
  "benda_tajam_atau_logam",
  "bekas_kemasan_berbahaya",
  "barang_ilegal",
  "tidak_ada",
]);
const VALID_CONFIDENCE = new Set<string>(["rendah", "sedang", "tinggi"]);

export function sanitizeClassifierOutput(raw: unknown): SanitizedAiClassifierOutput {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const kategori =
    typeof obj.kategori_material === "string" &&
    VALID_CATEGORIES.has(obj.kategori_material)
      ? (obj.kategori_material as AiDetectedCategory)
      : "tidak_dikenali";

  const jenisBahan =
    typeof obj.jenis_bahan === "string" && obj.jenis_bahan.trim().length > 0
      ? obj.jenis_bahan.trim().slice(0, 60)
      : "Bahan sisa produksi";

  const kondisi =
    typeof obj.kondisi === "string" && VALID_CONDITIONS.has(obj.kondisi)
      ? (obj.kondisi as MaterialCondition)
      : "tidak_jelas";

  const kebersihan =
    typeof obj.kebersihan === "string" && VALID_CLEANLINESS.has(obj.kebersihan)
      ? (obj.kebersihan as MaterialCleanliness)
      : "tidak_jelas";

  const rawHazards = Array.isArray(obj.tanda_bahaya)
    ? obj.tanda_bahaya.filter(
        (item): item is HazardFlag =>
          typeof item === "string" && VALID_HAZARDS.has(item),
      )
    : [];
  const filteredHazards = rawHazards.filter((h) => h !== "tidak_ada");
  const tandaBahaya: HazardFlag[] =
    filteredHazards.length > 0 ? Array.from(new Set(filteredHazards)) : ["tidak_ada"];

  const bukanBahanSisa = Boolean(obj.bukan_bahan_sisa);

  const keyakinan =
    typeof obj.keyakinan === "string" && VALID_CONFIDENCE.has(obj.keyakinan)
      ? (obj.keyakinan as AiConfidenceLevel)
      : "rendah";

  const alasan =
    typeof obj.alasan === "string" && obj.alasan.trim().length > 0
      ? obj.alasan.trim().slice(0, 200)
      : "Hasil penyaringan awal AI. Keputusan akhir tetap berada pada verifikasi admin.";

  const pertanyaanLanjutan = Array.isArray(obj.pertanyaan_lanjutan)
    ? obj.pertanyaan_lanjutan
        .filter((q): q is string => typeof q === "string" && q.trim().length > 0)
        .slice(0, 2)
        .map((q) => q.trim().slice(0, 140))
    : [];

  return {
    kategori_material: kategori,
    jenis_bahan: jenisBahan,
    kondisi,
    kebersihan,
    tanda_bahaya: tandaBahaya,
    bukan_bahan_sisa: bukanBahanSisa,
    keyakinan,
    alasan,
    pertanyaan_lanjutan: pertanyaanLanjutan,
  };
}

export interface UpcyclingIdeaOutput {
  nama_produk: string;
  tingkat_kesulitan: "mudah" | "sedang" | "sulit";
  alat_atau_proses: string[];
  catatan_keamanan: string;
  perkiraan_nilai_tambah: string;
}

const CARDBOARD_FALLBACK_IDEAS: readonly UpcyclingIdeaOutput[] = [
  {
    nama_produk: "Kotak Kemasan & Organizer Meja UMKM",
    tingkat_kesulitan: "mudah",
    alat_atau_proses: ["Cutter", "Penggaris besi", "Lem putih/kertas", "Pelipatan pola"],
    catatan_keamanan:
      "Pastikan kardus kering, tidak berjamur, dan bukan bekas kemasan bahan kimia atau B3.",
    perkiraan_nilai_tambah: "Estimasi Rp15.000 – Rp45.000 per set (tergantung finishing)",
  },
  {
    nama_produk: "Kertas Daur Ulang & Tag Produk Kraft",
    tingkat_kesulitan: "sedang",
    alat_atau_proses: ["Blender pulp", "Screen cetak kertas", "Bak rendam", "Pengeringan alami"],
    catatan_keamanan:
      "Pisahkan lakban plastik dan staples logam sebelum proses perendaman pulp.",
    perkiraan_nilai_tambah: "Estimasi Rp25.000 – Rp75.000 per pak (50 lembar tag)",
  },
  {
    nama_produk: "Lampu Hias / Display Rak Karton Modular",
    tingkat_kesulitan: "sedang",
    alat_atau_proses: ["Pola potong presisi", "Lem kayu/kertas", "Coating pelindung anti-lembap"],
    catatan_keamanan:
      "Gunakan lampu LED rendah panas agar aman dari risiko terbakar.",
    perkiraan_nilai_tambah: "Estimasi Rp60.000 – Rp180.000 per unit",
  },
];

const CATEGORY_DEFAULT_IDEAS: Record<SaberCategory, readonly UpcyclingIdeaOutput[]> = {
  organik: [
    {
      nama_produk: "Kompos Organik & Media Tanam",
      tingkat_kesulitan: "mudah",
      alat_atau_proses: ["Komposter / ember berlubang", "Pencacahan", "Fermentasi EM4"],
      catatan_keamanan:
        "Bukan untuk konsumsi manusia atau hewan. Gunakan sarung tangan dan jaga aerasi agar tidak berjamur patogen.",
      perkiraan_nilai_tambah: "Estimasi Rp10.000 – Rp25.000 per kg kompos jadi",
    },
    {
      nama_produk: "Media Budidaya Maggot / BSF",
      tingkat_kesulitan: "sedang",
      alat_atau_proses: ["Biopond", "Pencacahan halus", "Pengaturan kelembapan"],
      catatan_keamanan:
        "Pastikan bebas plastik, kaca, dan residu deterjen/kimia sebelum masuk biopond.",
      perkiraan_nilai_tambah: "Estimasi peningkatan efisiensi pakan 20% – 40%",
    },
    {
      nama_produk: "Pewarna Alami Tekstil / Lulur Non-Pangan / Briket Biomassa",
      tingkat_kesulitan: "sedang",
      alat_atau_proses: ["Pengeringan penuh", "Ekstraksi perebusan / pencetakan briket"],
      catatan_keamanan:
        "Khusus aplikasi non-pangan; uji alergi/keamanan sebelum dipasarkan sebagai produk kriya.",
      perkiraan_nilai_tambah: "Estimasi Rp20.000 – Rp60.000 per batch olahan",
    },
  ],
  kain: [
    {
      nama_produk: "Tote Bag, Pouch & Aksesori Patchwork",
      tingkat_kesulitan: "mudah",
      alat_atau_proses: ["Mesin jahit", "Gunting kain", "Setrika", "Pola jahit"],
      catatan_keamanan:
        "Cuci dan pastikan kain bebas jarum/peniti tersembunyi serta noda bahan kimia.",
      perkiraan_nilai_tambah: "Estimasi Rp25.000 – Rp95.000 per produk",
    },
    {
      nama_produk: "Keset Anyaman / Isian Bantal & Boneka",
      tingkat_kesulitan: "mudah",
      alat_atau_proses: ["Pemotongan strip", "Anyaman / pencacahan serat"],
      catatan_keamanan:
        "Gunakan masker debu saat mencacah kain agar serat halus tidak terhirup.",
      perkiraan_nilai_tambah: "Estimasi Rp15.000 – Rp50.000 per unit",
    },
  ],
  kayu: [
    {
      nama_produk: "Tatakan Gelas, Rak Dinding & Dekorasi Meja",
      tingkat_kesulitan: "mudah",
      alat_atau_proses: ["Amplas", "Gergaji tangan", "Lem kayu", "Finishing water-based"],
      catatan_keamanan:
        "Periksa dan cabut seluruh paku/logam sebelum memotong; gunakan kacamata & masker debu kayu.",
      perkiraan_nilai_tambah: "Estimasi Rp35.000 – Rp150.000 per set",
    },
    {
      nama_produk: "Panel Mozaik Kayu / Briket Serbuk Gergaji",
      tingkat_kesulitan: "sedang",
      alat_atau_proses: ["Pemilahan ketebalan", "Perekatan panel / press briket"],
      catatan_keamanan:
        "Jangan gunakan kayu berpelapis cat kimia untuk pembakaran atau peralatan makan.",
      perkiraan_nilai_tambah: "Estimasi Rp75.000 – Rp250.000 per panel",
    },
  ],
  kardus: CARDBOARD_FALLBACK_IDEAS,
  plastik: [
    {
      nama_produk: "Papan Lembaran / Tatakan Coaster Plastik Daur Ulang",
      tingkat_kesulitan: "sedang",
      alat_atau_proses: ["Pemilahan jenis resin", "Pencucian", "Pencacahan", "Heat-press dengan ventilasi"],
      catatan_keamanan:
        "DILARANG menggunakan bekas kemasan B3/pestisida. Wajib ventilasi baik saat pemanasan dan bukan untuk kontak makanan.",
      perkiraan_nilai_tambah: "Estimasi Rp30.000 – Rp120.000 per lembar/set",
    },
    {
      nama_produk: "Pot Tanaman & Wadah Penyimpanan Modular",
      tingkat_kesulitan: "mudah",
      alat_atau_proses: ["Pencucian bersih", "Pemotongan rapi", "Pengecatan eksterior"],
      catatan_keamanan:
        "Haluskan tepi potongan agar tidak tajam; khusus penggunaan non-pangan.",
      perkiraan_nilai_tambah: "Estimasi Rp15.000 – Rp45.000 per unit",
    },
  ],
};

export function buildRuleBasedUpcyclingIdeas(input: {
  category: SaberCategory;
  jenisBahan: string;
  quantity: number;
  unit: string;
}): UpcyclingIdeaOutput[] {
  const legacyCategory = mapSaberCategoryToLegacy(input.category);
  if (!legacyCategory) {
    return [...CARDBOARD_FALLBACK_IDEAS];
  }

  try {
    const provenance = {
      source: "seller" as const,
      reportId: "saber-upcycling-fallback",
      reportedAt: new Date().toISOString(),
    };
    const material = materialFromReports(
      {
        materialCategory: legacyCategory,
        materialName: input.jenisBahan || CATEGORY_RULES[input.category].label,
        materialProvenance: provenance,
      },
      [
        {
          provenance,
          report: {
            origin: "UMKM lokal",
            risks: {
              medical_waste: false,
              sharps: false,
              hazardous_chemical_residue: false,
              unknown_chemical_container: false,
              potential_contamination: false,
              prohibited_material: false,
              other_safety_concern: false,
            },
            ...(legacyCategory === "organic" ? { storageDays: 1 } : {}),
            ...(legacyCategory === "plastic" ? { previousPlasticUse: "ordinary" as const } : {}),
            ...(legacyCategory === "wood" ? { chemicalTreatment: false } : {}),
          },
        },
      ],
    );

    const rec = recommendUpcycling({
      material,
      quantity: {
        value: Math.max(0.1, input.quantity || 1),
        unit: input.unit || "kg",
      },
      buyer: {},
    });

    if (rec.recommendations.length > 0) {
      return rec.recommendations.slice(0, 3).map((item) => ({
        nama_produk: item.productName,
        tingkat_kesulitan:
          item.difficulty === "beginner"
            ? "mudah"
            : item.difficulty === "intermediate"
              ? "sedang"
              : "sulit",
        alat_atau_proses:
          item.tools.length > 0
            ? [...item.tools]
            : ["Peralatan dasar pengrajin"],
        catatan_keamanan:
          item.safetyLimitations[0] ?? CATEGORY_RULES[input.category].safetyGuidance,
        perkiraan_nilai_tambah:
          "Estimasi nilai tambah bergantung pada skala batch & finishing (gunakan simulator ekonomi untuk rincian).",
      }));
    }
  } catch {
    // Fall through to curated SABER defaults
  }

  return [...CATEGORY_DEFAULT_IDEAS[input.category]];
}
