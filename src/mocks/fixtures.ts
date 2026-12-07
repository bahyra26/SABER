import {
  assessMaterialIntelligence,
  conditionLabels,
  materialFromReports,
  materialSafetyPolicy,
  riskIndicators,
  type MaterialAnalysis,
  type MaterialIntelligenceResult,
  type MaterialReport,
  type RecordedMaterialReport,
} from "../lib/ai";
import { type SellerCategory } from "../lib/materials";
import {
  MOCK_REVISED_POLICY_CONFIG,
  evaluateRevisedPolicyOverlay,
} from "../lib/policy/mock-revised-policy";
import type {
  AuditLogVM,
  CartItemVM,
  DeliveryMethod,
  MaterialVM,
  NotificationVM,
  OrderVM,
  ReportVM,
  ReviewerReportRecord,
  RevisedBlacklistChecklist,
  TransactionVM,
  UserVM,
} from "../types/domain";

export const DEMO_BASE_MS = Date.UTC(2026, 11, 4, 1, 0, 0);
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const DEMO_CITY = MOCK_REVISED_POLICY_CONFIG.demoCityPlaceholder;

function makeSvgPlaceholder(label: string, bg: string, fg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="${bg}"/><rect x="24" y="24" width="592" height="352" rx="16" fill="none" stroke="${fg}" stroke-width="2" stroke-dasharray="8 8"/><text x="320" y="195" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="600" fill="${fg}">${label}</text><text x="320" y="230" text-anchor="middle" font-family="sans-serif" font-size="14" fill="${fg}">Foto Simulasi Lokal SABER</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const categoryPlaceholderImages: Record<SellerCategory, string> = {
  textile: makeSvgPlaceholder("Tekstil Sisa Produksi", "#f4f4f5", "#27272a"),
  wood: makeSvgPlaceholder("Kayu Sisa Produksi", "#f5f5f4", "#44403c"),
  plastic: makeSvgPlaceholder("Plastik Sisa Produksi", "#f1f5f9", "#334155"),
  paper: makeSvgPlaceholder("Kardus & Kertas", "#f5f5f4", "#44403c"),
  organic: makeSvgPlaceholder("Bahan Organik Sisa", "#f4f4f5", "#3f3f46"),
  unknown: makeSvgPlaceholder("Material Manual / Lainnya", "#e4e4e7", "#18181b"),
};

export function computeMaterialIntelligence(input: {
  id: string;
  category: SellerCategory;
  name: string;
  quantity: number;
  unit: string;
  intendedUse?: string;
  createdAt: number;
  sellerReport?: MaterialReport;
  reviewerReport?: ReviewerReportRecord;
  analysis?: MaterialAnalysis;
}): MaterialIntelligenceResult {
  const sellerProvenance = {
    source: "seller" as const,
    reportId: input.id,
    reportedAt: new Date(input.createdAt).toISOString(),
  };
  const reports: RecordedMaterialReport[] = [];
  if (input.sellerReport) {
    reports.push({ report: input.sellerReport, provenance: sellerProvenance });
  }
  if (input.reviewerReport) {
    reports.push({
      report: input.reviewerReport.report,
      provenance: {
        source: "human_review",
        reviewId: `${input.id}-rev`,
        reviewerId: input.reviewerReport.actorId,
        reviewedAt: new Date(input.reviewerReport.recordedAt).toISOString(),
      },
    });
  }
  const material = materialFromReports(
    {
      materialCategory: input.category,
      materialName: input.name.trim() || "Material belum dinamai",
      materialProvenance: sellerProvenance,
    },
    reports,
  );
  return assessMaterialIntelligence({
    material,
    quantity: { value: Math.max(0.01, input.quantity || 1), unit: input.unit.trim() || "kg" },
    ...(input.intendedUse ? { intendedUse: input.intendedUse } : {}),
    ...(input.analysis ? { classification: input.analysis } : {}),
  });
}

function allFalseRisks(): NonNullable<MaterialReport["risks"]> {
  return Object.fromEntries(riskIndicators.map((key) => [key, false])) as NonNullable<MaterialReport["risks"]>;
}

function cleanObservations(
  overrides: Partial<NonNullable<MaterialReport["observations"]>> = {},
): NonNullable<MaterialReport["observations"]> {
  return {
    ...(Object.fromEntries(conditionLabels.map((label) => [label, "not_observed"])) as NonNullable<
      MaterialReport["observations"]
    >),
    ...overrides,
  };
}

export function createDemoUsers(): UserVM[] {
  return [
    {
      id: "seller-1",
      role: "seller",
      name: "Budi Santoso",
      email: "seller@saber.demo",
      phone: "081234567890",
      profileCompleted: true,
      buyerProfileCompleted: true,
      sellerProfileCompleted: true,
      status: "active",
      buyerType: "umkm",
      businessName: "UD Konveksi & Kayu Jaya",
      businessType: "Konveksi & Pertukangan UMKM",
      picName: "Budi Santoso",
      city: DEMO_CITY,
      address: `Jl. Industri Raya No. 18, Rungkut, ${DEMO_CITY} (Kota Demo)`,
      pickupLocation: `Gudang B Workshop Genuk / Rungkut, ${DEMO_CITY}`,
      operationalHours: "Senin–Sabtu 08.00–16.00 WIB",
      description:
        "UMKM konveksi dan pertukangan ringan yang menyalurkan kain perca, serbuk, dan potongan kayu bersih.",
      materialInterests: ["textile", "wood"],
    },
    {
      id: "seller-new",
      role: "seller",
      name: "Dewi Penjual Baru",
      email: "seller-baru@saber.demo",
      phone: "085800112233",
      profileCompleted: false,
      buyerProfileCompleted: true,
      sellerProfileCompleted: false,
      status: "active",
      buyerType: "umkm",
      city: DEMO_CITY,
      address: `Jl. Kalirungkut No. 9, ${DEMO_CITY}`,
    },
    {
      id: "buyer-1",
      role: "buyer",
      name: "Siti Rahmawati",
      email: "buyer@saber.demo",
      phone: "081398765432",
      profileCompleted: true,
      buyerProfileCompleted: true,
      sellerProfileCompleted: false,
      status: "active",
      buyerType: "perajin",
      businessName: "Kreasi Daur Ulang Nusantara",
      city: DEMO_CITY,
      address: `Jl. Darmo Permai II No. 45, ${DEMO_CITY}`,
      materialInterests: ["textile", "wood", "plastic"],
    },
    {
      id: "buyer-new",
      role: "buyer",
      name: "Rina Pengrajin",
      email: "buyer-baru@saber.demo",
      phone: "085711223344",
      profileCompleted: false,
      buyerProfileCompleted: false,
      sellerProfileCompleted: false,
      status: "active",
    },
    {
      id: "buyer-luar-kota",
      role: "buyer",
      name: "Andi Pembeli Luar Kota",
      email: "buyer-malang@saber.demo",
      phone: "082144556677",
      profileCompleted: true,
      buyerProfileCompleted: true,
      sellerProfileCompleted: false,
      status: "active",
      buyerType: "umkm",
      businessName: "Studio Kerajinan Malang",
      city: "Malang",
      address: "Jl. Ijen No. 12, Malang",
      materialInterests: ["wood", "organic"],
    },
    {
      id: "buyer-suspended",
      role: "buyer",
      name: "Akun Ditangguhkan Demo",
      email: "suspended@saber.demo",
      phone: "081900001111",
      profileCompleted: true,
      buyerProfileCompleted: true,
      sellerProfileCompleted: false,
      status: "suspended",
      buyerType: "individu",
      city: DEMO_CITY,
      address: `${DEMO_CITY} Barat`,
      suspensionReason: "Simulasi akun ditangguhkan untuk pengujian penolakan login.",
    },
    {
      id: "admin-1",
      role: "admin",
      name: "Moderator SABER",
      email: "admin@saber.demo",
      phone: "081122334455",
      profileCompleted: true,
      status: "active",
    },
  ];
}

type FixtureBuildInput = Omit<
  MaterialVM,
  | "intelligence"
  | "sellerCorrected"
  | "characteristics"
  | "policyVersion"
  | "canPurchase"
  | "policyOverlay"
  | "deliveryMethods"
  | "expiresAt"
> & {
  sellerCorrected?: boolean | null;
  deliveryMethods?: DeliveryMethod[];
  expiresAt?: number | null;
  sellerBlacklistChecklist?: RevisedBlacklistChecklist;
  reviewerBlacklistChecklist?: RevisedBlacklistChecklist;
};

function buildMaterial(base: FixtureBuildInput, nowMs: number): MaterialVM {
  const intelligence = computeMaterialIntelligence({
    id: base.id,
    category: base.category,
    name: base.name,
    quantity: base.quantity,
    unit: base.unit,
    intendedUse: base.intendedUse,
    createdAt: base.createdAt,
    sellerReport: base.sellerReport,
    reviewerReport: base.reviewerReport,
    analysis: base.analysis,
  });

  const policyOverlay = evaluateRevisedPolicyOverlay({
    category: base.category,
    city: base.city,
    pickupAddress: base.pickupAddress,
    declaredFreeOfProhibitedMaterials: base.declaredFreeOfProhibitedMaterials,
    generatedAt: base.generatedAt,
    sellerReport: base.sellerReport,
    reviewerReport: base.reviewerReport,
    sellerBlacklistChecklist: base.sellerBlacklistChecklist,
    reviewerBlacklistChecklist: base.reviewerBlacklistChecklist,
    intelligence,
  });

  const deliveryMethods = base.deliveryMethods ?? policyOverlay.allowedDeliveryMethods;
  const expiresAt =
    base.expiresAt !== undefined
      ? base.expiresAt
      : base.uploadedAt !== null && policyOverlay.autoExpiryMs !== null
        ? base.uploadedAt + policyOverlay.autoExpiryMs
        : null;

  const notExpired = expiresAt === null || expiresAt > nowMs;
  const canPurchase =
    base.status === "published" &&
    notExpired &&
    base.quantity > 0 &&
    base.declaredFreeOfProhibitedMaterials &&
    Boolean(base.approvedPolicyVersion) &&
    deliveryMethods.length > 0 &&
    intelligence.safety.status === "no_known_policy_trigger" &&
    policyOverlay.status === "eligible";

  return {
    ...base,
    deliveryMethods,
    expiresAt,
    characteristics: policyOverlay.characteristics,
    policyVersion: policyOverlay.version,
    canPurchase,
    policyOverlay,
    sellerCorrected: base.sellerCorrected ?? intelligence.sellerCorrected,
    intelligence,
  };
}

export function createDemoMaterials(baseMs = DEMO_BASE_MS): MaterialVM[] {
  const policyVersion = materialSafetyPolicy.version;
  const overlayVersion = MOCK_REVISED_POLICY_CONFIG.policyVersion;

  return [
    buildMaterial(
      {
        id: "mat-textile-1",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Potongan Kain Katun & Linen Bersih",
        description:
          "Sisa potongan pola konveksi kemeja katun dan linen, rata-rata lebar 15–40 cm, sudah disortir dari benang lepas dan jarum.",
        category: "textile",
        subtype: "katun_linen",
        imageUrls: [categoryPlaceholderImages.textile],
        quantity: 12,
        unit: "kg",
        pricePerUnit: 15000,
        minimumOrder: 1,
        city: DEMO_CITY,
        pickupAddress: `Gudang B, Jl. Industri Raya No. 18, ${DEMO_CITY} (Kota Demo)`,
        availableHours: "Senin–Sabtu 08.00–16.00 WIB",
        status: "published",
        generatedAt: baseMs - 4 * DAY_MS,
        uploadedAt: baseMs - 3 * DAY_MS,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - 3 * DAY_MS,
        createdAt: baseMs - 3 * DAY_MS,
        updatedAt: baseMs - 2 * DAY_MS,
        conditionNote: "Kering, bersih, tersimpan dalam karung tertutup di ruang kering.",
        intendedUse: "textile_craft",
        approvedPolicyVersion: policyVersion,
        analysis: {
          status: "completed",
          modelVersion: "material-classifier-phase210-v1",
          predictedCategory: "textile",
          confidence: 0.94,
          scores: [
            { category: "textile", confidence: 0.94 },
            { category: "plastic", confidence: 0.03 },
            { category: "organic", confidence: 0.02 },
            { category: "wood", confidence: 0.01 },
          ],
          provider: "wasm",
          inferenceMs: 42,
          analyzedAt: baseMs - 3 * DAY_MS,
        },
        sellerReport: {
          origin: "Sisa pemotongan pola konveksi kemeja",
          materialSubtype: "katun_linen",
          moisture: "dry",
          storageConditions: "protected",
          storageDays: 2,
          observations: cleanObservations(),
          risks: allFalseRisks(),
        },
        adminNote: "Lolos pemeriksaan bukti demo.",
        version: 2,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-wood-1",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Bilah Kayu Jati Belanda Nonstruktural",
        description:
          "Potongan bilah kayu pinus bekas rangka peti kemas kering, beberapa bagian memiliki retak ujung namun masih bisa diamplas untuk kerajinan kecil.",
        category: "wood",
        subtype: "pinus_jati_belanda",
        imageUrls: [categoryPlaceholderImages.wood],
        quantity: 20,
        unit: "pcs",
        pricePerUnit: 4000,
        minimumOrder: 2,
        city: DEMO_CITY,
        pickupAddress: `Workshop Kayu, Jl. Industri Raya No. 18, ${DEMO_CITY} (Kota Demo)`,
        availableHours: "Senin–Sabtu 08.00–16.00 WIB",
        status: "published",
        generatedAt: baseMs - 5 * DAY_MS,
        uploadedAt: baseMs - 4 * DAY_MS,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - 4 * DAY_MS,
        createdAt: baseMs - 4 * DAY_MS,
        updatedAt: baseMs - 3 * DAY_MS,
        conditionNote: "Kering, tidak berpelitur/kimia, terdapat retak ringan di sebagian ujung.",
        intendedUse: "wood_non_structural_craft",
        approvedPolicyVersion: policyVersion,
        sellerReport: {
          origin: "Sisa pemotongan bilah furnitur ringan",
          materialSubtype: "pinus",
          moisture: "dry",
          storageConditions: "protected",
          storageDays: 4,
          chemicalTreatment: false,
          observations: cleanObservations({ physical_damage: "observed" }),
          risks: allFalseRisks(),
        },
        adminNote: "Catatan: tidak direkomendasikan untuk furnitur penahan beban karena retak ujung.",
        version: 2,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-plastic-1",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Botol PET Bening Terpilah (Eks Air Mineral)",
        description:
          "Botol PET kode resin 1 sudah dipisahkan tutup dan labelnya, dibilas air bersih, riwayat penggunaan air minum biasa.",
        category: "plastic",
        subtype: "pet",
        imageUrls: [categoryPlaceholderImages.plastic],
        quantity: 18,
        unit: "kg",
        pricePerUnit: 7500,
        minimumOrder: 2,
        city: DEMO_CITY,
        pickupAddress: `Gudang Sortir, Jl. Industri Raya No. 18, ${DEMO_CITY} (Kota Demo)`,
        availableHours: "Senin–Jumat 09.00–15.00 WIB",
        status: "published",
        generatedAt: baseMs - 4 * DAY_MS,
        uploadedAt: baseMs - 3 * DAY_MS,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - 3 * DAY_MS,
        createdAt: baseMs - 3 * DAY_MS,
        updatedAt: baseMs - 2 * DAY_MS,
        conditionNote: "Kering, remuk sebagian, bebas bau kimia.",
        intendedUse: "plastic_shredding",
        approvedPolicyVersion: policyVersion,
        sellerReport: {
          origin: "Kumpulan botol kemasan minuman kantor UMKM",
          materialSubtype: "pet",
          moisture: "dry",
          storageConditions: "protected",
          storageDays: 3,
          previousPlasticUse: "ordinary",
          observations: cleanObservations({ physical_damage: "observed" }),
          risks: allFalseRisks(),
        },
        adminNote: "Resin PET dengan riwayat pemakaian biasa terkonfirmasi.",
        version: 2,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-organic-1",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Sisa Sayur & Buah Pasar Bersih (Cepat Rusak 24 Jam)",
        description:
          "Sisa sortir sayuran hijau dan kulit buah segar dari dapur katering, bebas minyak goreng dan plastik pembungkus. Khusus kompos / olahan nonpangan.",
        category: "organic",
        subtype: "produce_scraps",
        imageUrls: [categoryPlaceholderImages.organic],
        quantity: 15,
        unit: "kg",
        pricePerUnit: 2500,
        minimumOrder: 2,
        city: DEMO_CITY,
        pickupAddress: `Area Kompos Katering, ${DEMO_CITY} Tengah (Kota Demo)`,
        availableHours: "Setiap hari 07.00–12.00 WIB",
        status: "published",
        generatedAt: baseMs - 6 * HOUR_MS,
        uploadedAt: baseMs - 4 * HOUR_MS,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - 4 * HOUR_MS,
        createdAt: baseMs - 4 * HOUR_MS,
        updatedAt: baseMs - 3 * HOUR_MS,
        conditionNote: "Lembap alami, baru disimpan hari ini di wadah tertutup. Bukan untuk konsumsi.",
        intendedUse: "composting",
        approvedPolicyVersion: policyVersion,
        sellerReport: {
          origin: "Sisa persiapan dapur katering nabati",
          materialSubtype: "produce_scraps",
          moisture: "damp",
          storageConditions: "protected",
          storageDays: 0,
          observations: cleanObservations(),
          risks: allFalseRisks(),
        },
        adminNote: "Masa tayang otomatis 24 jam sejak upload. Hanya pickup atau instan/same-day satu kota.",
        version: 2,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-pending-1",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Perca Denim Biru Tua (Menunggu Review)",
        description:
          "Sisa potongan celana denim tebal 12 oz, cocok untuk tas jinjing, organizer meja, atau alas gelas.",
        category: "textile",
        subtype: "denim",
        imageUrls: [categoryPlaceholderImages.textile],
        quantity: 8,
        unit: "kg",
        pricePerUnit: 18000,
        minimumOrder: 1,
        city: DEMO_CITY,
        pickupAddress: `Jl. Industri Raya No. 18, ${DEMO_CITY} (Kota Demo)`,
        availableHours: "Senin–Sabtu 08.00–16.00 WIB",
        status: "pending_review",
        generatedAt: baseMs - 10 * HOUR_MS,
        uploadedAt: baseMs - 3 * HOUR_MS,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - 3 * HOUR_MS,
        createdAt: baseMs - 3 * HOUR_MS,
        updatedAt: baseMs - 3 * HOUR_MS,
        conditionNote: "Kering dan bersih, tanpa noda minyak mesin.",
        intendedUse: "textile_craft",
        sellerReport: {
          origin: "Sisa produksi jahit celana denim",
          materialSubtype: "denim",
          moisture: "dry",
          storageConditions: "protected",
          storageDays: 2,
          observations: cleanObservations(),
          risks: allFalseRisks(),
        },
        version: 1,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-pending-glass",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Botol Kaca Bening Eks Sirup (Koreksi OOD)",
        description:
          "Contoh kasus OOD: AI memprediksi plastik 99.8%, penjual mengoreksi kategori menjadi Lainnya / belum diketahui untuk peninjauan manual.",
        category: "unknown",
        subtype: "kaca_bening",
        imageUrls: [categoryPlaceholderImages.unknown],
        quantity: 30,
        unit: "pcs",
        pricePerUnit: 1500,
        minimumOrder: 5,
        city: DEMO_CITY,
        pickupAddress: `Jl. Industri Raya No. 18, ${DEMO_CITY} (Kota Demo)`,
        availableHours: "Senin–Sabtu 08.00–16.00 WIB",
        status: "pending_review",
        generatedAt: baseMs - 12 * HOUR_MS,
        uploadedAt: baseMs - 2 * HOUR_MS,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - 2 * HOUR_MS,
        createdAt: baseMs - 2 * HOUR_MS,
        updatedAt: baseMs - 2 * HOUR_MS,
        conditionNote: "Botol kaca utuh sudah dicuci.",
        analysis: {
          status: "completed",
          modelVersion: "material-classifier-phase210-v1",
          predictedCategory: "plastic",
          confidence: 0.998,
          scores: [
            { category: "plastic", confidence: 0.998 },
            { category: "organic", confidence: 0.001 },
            { category: "textile", confidence: 0.001 },
            { category: "wood", confidence: 0 },
          ],
          provider: "wasm",
          inferenceMs: 38,
          analyzedAt: baseMs - 2 * HOUR_MS,
        },
        sellerCorrected: true,
        sellerReport: {
          origin: "Sisa kemasan botol sirup minuman UMKM",
          materialSubtype: "kaca",
          moisture: "dry",
          storageConditions: "protected",
          storageDays: 4,
          observations: cleanObservations(),
          risks: allFalseRisks(),
        },
        version: 1,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-pending-lowconf",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Sisa Campuran Kertas & Kain (Confidence Rendah 46%)",
        description:
          "Fixture uji confidence rendah / kategori belum pasti; tidak pernah terbit otomatis meskipun bersih.",
        category: "unknown",
        subtype: "campuran_kertas_kain",
        imageUrls: [categoryPlaceholderImages.unknown],
        quantity: 7,
        unit: "kg",
        pricePerUnit: 4000,
        minimumOrder: 1,
        city: DEMO_CITY,
        pickupAddress: `Jl. Industri Raya No. 18, ${DEMO_CITY} (Kota Demo)`,
        availableHours: "Senin–Sabtu 08.00–16.00 WIB",
        status: "pending_review",
        generatedAt: baseMs - 5 * HOUR_MS,
        uploadedAt: baseMs - 90 * 60_000,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - 90 * 60_000,
        createdAt: baseMs - 90 * 60_000,
        updatedAt: baseMs - 90 * 60_000,
        conditionNote: "Campuran bahan kering, confidence AI rendah.",
        analysis: {
          status: "needs_review",
          modelVersion: "material-classifier-phase210-v1",
          predictedCategory: "textile",
          confidence: 0.46,
          scores: [
            { category: "textile", confidence: 0.46 },
            { category: "organic", confidence: 0.24 },
            { category: "wood", confidence: 0.2 },
            { category: "plastic", confidence: 0.1 },
          ],
          provider: "wasm",
          inferenceMs: 39,
          analyzedAt: baseMs - 90 * 60_000,
        },
        sellerReport: {
          origin: "Sortir ruang pengepakan",
          moisture: "dry",
          storageConditions: "protected",
          storageDays: 2,
          observations: cleanObservations(),
          risks: allFalseRisks(),
        },
        version: 1,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-pending-incomplete",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Serpihan Plastik Campuran (Bukti Belum Lengkap)",
        description:
          "Lot plastik campuran tanpa keterangan asal bahan dan riwayat pemakaian sebelumnya; digunakan untuk menguji status informasi kurang.",
        category: "plastic",
        subtype: undefined,
        imageUrls: [categoryPlaceholderImages.plastic],
        quantity: 6,
        unit: "kg",
        pricePerUnit: 5000,
        minimumOrder: 1,
        city: DEMO_CITY,
        pickupAddress: `Jl. Industri Raya No. 18, ${DEMO_CITY} (Kota Demo)`,
        availableHours: "Senin–Sabtu 08.00–16.00 WIB",
        status: "pending_review",
        generatedAt: baseMs - 6 * HOUR_MS,
        uploadedAt: baseMs - 90 * 60_000,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - 90 * 60_000,
        createdAt: baseMs - 90 * 60_000,
        updatedAt: baseMs - 90 * 60_000,
        conditionNote: "Asal bahan dan riwayat pemakaian belum diketahui.",
        intendedUse: "plastic_shredding",
        sellerReport: {
          origin: null,
          moisture: "dry",
          storageConditions: "protected",
          storageDays: null,
          previousPlasticUse: null,
          observations: { physical_damage: "unknown", visible_stains: "unknown" },
          risks: { ...allFalseRisks(), unknown_chemical_container: null },
        },
        version: 1,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-draft-undeclared",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Draf Kardus Bekas (Belum Deklarasi)",
        description:
          "Draf material yang sengaja disimpan tanpa deklarasi dan waktu produksi untuk menguji bahwa draft diizinkan sementara submit ditolak.",
        category: "paper",
        subtype: "kardus_lembaran",
        imageUrls: [categoryPlaceholderImages.paper],
        quantity: 12,
        unit: "kg",
        pricePerUnit: 3500,
        minimumOrder: 1,
        city: DEMO_CITY,
        pickupAddress: "",
        availableHours: "08.00–16.00 WIB",
        status: "draft",
        generatedAt: null,
        uploadedAt: null,
        declaredFreeOfProhibitedMaterials: false,
        declarationPolicyVersion: null,
        declaredAt: null,
        createdAt: baseMs - HOUR_MS,
        updatedAt: baseMs - HOUR_MS,
        conditionNote: "Kering.",
        sellerReport: {
          origin: "Sisa pengepakan toko",
          moisture: "dry",
          storageConditions: "protected",
          storageDays: 1,
          chemicalTreatment: false,
          observations: cleanObservations(),
          risks: allFalseRisks(),
        },
        version: 1,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-blocked-1",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Wadah Plastik Bekas Cairan Medis (Diblokir)",
        description:
          "Contoh fixture risiko terlarang: terdapat deklarasi limbah medis dan residu kimia berbahaya sehingga diblokir oleh guardrail keselamatan.",
        category: "plastic",
        subtype: "hdpe",
        imageUrls: [categoryPlaceholderImages.plastic],
        quantity: 5,
        unit: "kg",
        pricePerUnit: 3000,
        minimumOrder: 1,
        city: DEMO_CITY,
        pickupAddress: `Jl. Industri Raya No. 18, ${DEMO_CITY} (Kota Demo)`,
        availableHours: "Senin–Sabtu 08.00–16.00 WIB",
        status: "pending_review",
        generatedAt: baseMs - 4 * HOUR_MS,
        uploadedAt: baseMs - HOUR_MS,
        declaredFreeOfProhibitedMaterials: false,
        declarationPolicyVersion: overlayVersion,
        declaredAt: null,
        createdAt: baseMs - HOUR_MS,
        updatedAt: baseMs - HOUR_MS,
        conditionNote: "Mengandung deklarasi limbah medis / residu berbahaya (uji guardrail).",
        intendedUse: "plastic_shredding",
        sellerReport: {
          origin: "Klinik lokal (simulasi blokir)",
          materialSubtype: "hdpe",
          moisture: "dry",
          storageConditions: "protected",
          storageDays: 1,
          previousPlasticUse: "medical",
          observations: cleanObservations(),
          risks: {
            ...allFalseRisks(),
            medical_waste: true,
            hazardous_chemical_residue: true,
          },
        },
        adminNote: "Guardrail memblokir publikasi karena indikasi limbah medis dan residu kimia berbahaya.",
        version: 1,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-blocked-mold",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Kulit Buah Busuk Berat & Berjamur (Uji Selisih Kompos vs Blacklist)",
        description:
          "Fixture uji selisih aturan: Phase 8 memberi skor kompos tinggi, namun daftar hitam dokumen revisi memblokir bahan busuk berat atau berjamur.",
        category: "organic",
        subtype: "produce_scraps",
        imageUrls: [categoryPlaceholderImages.organic],
        quantity: 10,
        unit: "kg",
        pricePerUnit: 1500,
        minimumOrder: 2,
        city: DEMO_CITY,
        pickupAddress: `Area Pasar, ${DEMO_CITY} (Kota Demo)`,
        availableHours: "07.00–12.00 WIB",
        status: "pending_review",
        generatedAt: baseMs - 36 * HOUR_MS,
        uploadedAt: baseMs - HOUR_MS,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - HOUR_MS,
        createdAt: baseMs - HOUR_MS,
        updatedAt: baseMs - HOUR_MS,
        conditionNote: "Pembusukan berat dengan jamur terlihat (harus diblokir overlay revisi).",
        intendedUse: "composting",
        sellerBlacklistChecklist: {
          hazardous_chemical_b3: "absent",
          medical_waste: "absent",
          severe_decay_or_mold: "present",
          unseparated_sharps_or_hazardous_metal: "absent",
          hazardous_packaging: "absent",
          illegal_goods: "absent",
        },
        sellerReport: {
          origin: "Sisa sortir pasar",
          materialSubtype: "produce_scraps",
          moisture: "damp",
          storageConditions: "protected",
          storageDays: 2,
          observations: cleanObservations({ visible_decay: "observed", suspected_mold: "observed" }),
          risks: allFalseRisks(),
        },
        version: 1,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-blocked-packaging",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Jeriken HDPE Bekas Pelarut Kimia (Uji Kemasan Berbahaya)",
        description:
          "Fixture uji daftar hitam: bekas kemasan bahan kimia berbahaya (previousPlasticUse: chemical) harus diblokir oleh kebijakan revisi.",
        category: "plastic",
        subtype: "hdpe",
        imageUrls: [categoryPlaceholderImages.plastic],
        quantity: 9,
        unit: "kg",
        pricePerUnit: 4500,
        minimumOrder: 1,
        city: DEMO_CITY,
        pickupAddress: `Gudang Sortir, ${DEMO_CITY} (Kota Demo)`,
        availableHours: "08.00–16.00 WIB",
        status: "pending_review",
        generatedAt: baseMs - 24 * HOUR_MS,
        uploadedAt: baseMs - 45 * 60_000,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - 45 * 60_000,
        createdAt: baseMs - 45 * 60_000,
        updatedAt: baseMs - 45 * 60_000,
        conditionNote: "Bekas wadah bahan kimia bengkel.",
        intendedUse: "plastic_shredding",
        sellerBlacklistChecklist: {
          hazardous_chemical_b3: "absent",
          medical_waste: "absent",
          severe_decay_or_mold: "absent",
          unseparated_sharps_or_hazardous_metal: "absent",
          hazardous_packaging: "present",
          illegal_goods: "absent",
        },
        sellerReport: {
          origin: "Bengkel pengecatan lokal",
          materialSubtype: "hdpe",
          moisture: "dry",
          storageConditions: "protected",
          storageDays: 3,
          previousPlasticUse: "chemical",
          observations: cleanObservations(),
          risks: allFalseRisks(),
        },
        version: 1,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-pending-expired",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Kulit Pisang Segar (Kedaluwarsa Sebelum Review)",
        description:
          "Fixture uji batas masa tayang: diunggah 30 jam lalu dengan masa tayang otomatis 24 jam sehingga kedaluwarsa sebelum admin menyetujui.",
        category: "organic",
        subtype: "produce_scraps",
        imageUrls: [categoryPlaceholderImages.organic],
        quantity: 6,
        unit: "kg",
        pricePerUnit: 2000,
        minimumOrder: 1,
        city: DEMO_CITY,
        pickupAddress: `Area Kompos, ${DEMO_CITY} (Kota Demo)`,
        availableHours: "07.00–12.00 WIB",
        status: "pending_review",
        generatedAt: baseMs - 32 * HOUR_MS,
        uploadedAt: baseMs - 30 * HOUR_MS,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - 30 * HOUR_MS,
        createdAt: baseMs - 30 * HOUR_MS,
        updatedAt: baseMs - 30 * HOUR_MS,
        conditionNote: "Masuk antrean lebih dari 24 jam lalu.",
        intendedUse: "composting",
        sellerReport: {
          origin: "Usaha gorengan UMKM",
          materialSubtype: "produce_scraps",
          moisture: "damp",
          storageConditions: "protected",
          storageDays: 1,
          observations: cleanObservations(),
          risks: allFalseRisks(),
        },
        version: 1,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-revision-1",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Kardus & Serbuk Kayu Campur",
        description: "Perlu klarifikasi apakah kayu pernah mendapat perlakuan pelapis kimia anti-rayap.",
        category: "wood",
        subtype: "serbuk_kayu",
        imageUrls: [categoryPlaceholderImages.wood],
        quantity: 10,
        unit: "kg",
        pricePerUnit: 3000,
        minimumOrder: 2,
        city: DEMO_CITY,
        pickupAddress: `Jl. Industri Raya No. 18, ${DEMO_CITY} (Kota Demo)`,
        availableHours: "Senin–Sabtu 08.00–16.00 WIB",
        status: "revision_required",
        generatedAt: baseMs - 4 * DAY_MS,
        uploadedAt: baseMs - 3 * DAY_MS,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - 3 * DAY_MS,
        createdAt: baseMs - 3 * DAY_MS,
        updatedAt: baseMs - DAY_MS,
        conditionNote: "Belum dikonfirmasi riwayat perlakuan kimia kayu.",
        intendedUse: "wood_non_structural_craft",
        sellerReport: {
          origin: "Sisa gergaji bengkel kayu",
          moisture: "dry",
          storageConditions: "protected",
          storageDays: 4,
          chemicalTreatment: null,
          observations: cleanObservations(),
          risks: allFalseRisks(),
        },
        adminNote: "Mohon lengkapi pernyataan apakah kayu mengalami perlakuan kimia/cat.",
        version: 1,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-expired-1",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Ampas Kopi Seduhan Kafe (Kedaluwarsa)",
        description: "Listing contoh pernah disetujui namun masa aktif 24 jam sudah lewat sehingga nonaktif dan tidak dapat dibeli.",
        category: "organic",
        subtype: "coffee_grounds",
        imageUrls: [categoryPlaceholderImages.organic],
        quantity: 5,
        unit: "kg",
        pricePerUnit: 2000,
        minimumOrder: 1,
        city: DEMO_CITY,
        pickupAddress: `${DEMO_CITY} Tengah (Kota Demo)`,
        availableHours: "08.00–12.00 WIB",
        status: "expired",
        generatedAt: baseMs - 52 * HOUR_MS,
        uploadedAt: baseMs - 48 * HOUR_MS,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - 48 * HOUR_MS,
        createdAt: baseMs - 48 * HOUR_MS,
        updatedAt: baseMs - 24 * HOUR_MS,
        conditionNote: "Sudah melewati masa aktif 24 jam sejak upload.",
        intendedUse: "composting",
        approvedPolicyVersion: policyVersion,
        sellerReport: {
          origin: "Kedai kopi lokal",
          materialSubtype: "coffee_grounds",
          moisture: "damp",
          storageConditions: "protected",
          storageDays: 1,
          observations: cleanObservations(),
          risks: allFalseRisks(),
        },
        version: 2,
      },
      baseMs,
    ),
    buildMaterial(
      {
        id: "mat-soldout-1",
        sellerId: "seller-1",
        sellerName: "UD Konveksi & Kayu Jaya",
        name: "Potongan Kain Kanvas Tebal (Stok Habis)",
        description: "Listing contoh dengan stok 0 untuk memverifikasi tombol beli nonaktif dan penanda favorit.",
        category: "textile",
        subtype: "kanvas",
        imageUrls: [categoryPlaceholderImages.textile],
        quantity: 0,
        unit: "kg",
        pricePerUnit: 22000,
        minimumOrder: 1,
        city: DEMO_CITY,
        pickupAddress: `Jl. Industri Raya No. 18, ${DEMO_CITY} (Kota Demo)`,
        availableHours: "08.00–16.00 WIB",
        status: "sold_out",
        generatedAt: baseMs - 4 * DAY_MS,
        uploadedAt: baseMs - 3 * DAY_MS,
        declaredFreeOfProhibitedMaterials: true,
        declarationPolicyVersion: overlayVersion,
        declaredAt: baseMs - 3 * DAY_MS,
        createdAt: baseMs - 3 * DAY_MS,
        updatedAt: baseMs - DAY_MS,
        conditionNote: "Kering, bersih, stok habis.",
        intendedUse: "textile_craft",
        approvedPolicyVersion: policyVersion,
        sellerReport: {
          origin: "Workshop tas kanvas",
          materialSubtype: "kanvas",
          moisture: "dry",
          storageConditions: "protected",
          storageDays: 1,
          observations: cleanObservations(),
          risks: allFalseRisks(),
        },
        version: 3,
      },
      baseMs,
    ),
  ];
}

export function createDemoCart(materials: MaterialVM[]): Record<string, CartItemVM[]> {
  const textile = materials.find((item) => item.id === "mat-textile-1");
  if (!textile) return {};
  return {
    "buyer-1": [
      {
        id: "cart-item-1",
        materialId: textile.id,
        sellerId: textile.sellerId,
        sellerName: textile.sellerName,
        materialName: textile.name,
        category: textile.category,
        imageUrl: textile.imageUrls[0],
        quantity: 2,
        unit: textile.unit,
        pricePerUnit: textile.pricePerUnit,
        minimumOrder: textile.minimumOrder,
        availableStock: textile.quantity,
        city: textile.city,
        status: textile.status,
        expiresAt: textile.expiresAt,
      },
    ],
  };
}

export function createDemoOrders(materials: MaterialVM[], baseMs = DEMO_BASE_MS): OrderVM[] {
  const wood = materials.find((item) => item.id === "mat-wood-1");
  const textile = materials.find((item) => item.id === "mat-textile-1");
  const organic = materials.find((item) => item.id === "mat-organic-1");
  const orders: OrderVM[] = [];

  if (wood) {
    orders.push({
      id: "ORD-2026-001",
      sellerId: "seller-1",
      sellerName: "UD Konveksi & Kayu Jaya",
      buyerId: "buyer-1",
      buyerName: "Siti Rahmawati",
      buyerPhone: "081398765432",
      city: DEMO_CITY,
      items: [
        {
          id: "oi-1",
          materialId: wood.id,
          sellerId: wood.sellerId,
          sellerName: wood.sellerName,
          materialName: wood.name,
          category: wood.category,
          imageUrl: wood.imageUrls[0],
          quantity: 5,
          unit: wood.unit,
          pricePerUnit: wood.pricePerUnit,
          minimumOrder: wood.minimumOrder,
          availableStock: wood.quantity,
          city: wood.city,
          status: wood.status,
          expiresAt: wood.expiresAt,
        },
      ],
      subtotal: 20000,
      deliveryFee: 0,
      total: 20000,
      deliveryMethod: "pickup",
      pickupSchedule: `Besok, 10.00 WIB di Workshop ${DEMO_CITY}`,
      paymentMethodId: "demo_va",
      paymentMethodLabel: "SIMULASI — tidak ada transfer uang",
      paymentMode: "simulated",
      status: "paid",
      paymentStatus: "paid",
      timeline: [
        { key: "created", label: "Pesanan dibuat", at: baseMs - 4 * HOUR_MS, actorRole: "buyer" },
        { key: "paid", label: "SIMULASI — tidak ada transfer uang (status terbayar demo)", at: baseMs - 3 * HOUR_MS, actorRole: "system" },
      ],
      createdAt: baseMs - 4 * HOUR_MS,
      updatedAt: baseMs - 3 * HOUR_MS,
    });
  }

  if (textile) {
    orders.push({
      id: "ORD-2026-002",
      sellerId: "seller-1",
      sellerName: "UD Konveksi & Kayu Jaya",
      buyerId: "buyer-1",
      buyerName: "Siti Rahmawati",
      buyerPhone: "081398765432",
      city: DEMO_CITY,
      items: [
        {
          id: "oi-2",
          materialId: textile.id,
          sellerId: textile.sellerId,
          sellerName: textile.sellerName,
          materialName: textile.name,
          category: textile.category,
          imageUrl: textile.imageUrls[0],
          quantity: 3,
          unit: textile.unit,
          pricePerUnit: textile.pricePerUnit,
          minimumOrder: textile.minimumOrder,
          availableStock: textile.quantity,
          city: textile.city,
          status: textile.status,
          expiresAt: textile.expiresAt,
        },
      ],
      subtotal: 45000,
      deliveryFee: 15000,
      total: 60000,
      deliveryMethod: "local_courier",
      deliveryAddress: `Jl. Darmo Permai II No. 45, ${DEMO_CITY}`,
      paymentMethodId: "demo_va",
      paymentMethodLabel: "SIMULASI — tidak ada transfer uang",
      paymentMode: "simulated",
      status: "completed",
      paymentStatus: "paid",
      timeline: [
        { key: "created", label: "Pesanan dibuat", at: baseMs - 3 * DAY_MS, actorRole: "buyer" },
        { key: "paid", label: "SIMULASI — tidak ada transfer uang (status terbayar demo)", at: baseMs - 3 * DAY_MS + 60_000, actorRole: "system" },
        { key: "accepted", label: "Diterima penjual", at: baseMs - 2 * DAY_MS, actorRole: "seller" },
        { key: "handed_over", label: "Diserahkan ke kurir lokal", at: baseMs - DAY_MS, actorRole: "seller" },
        { key: "completed", label: "Dikonfirmasi diterima pembeli", at: baseMs - 12 * HOUR_MS, actorRole: "buyer" },
      ],
      createdAt: baseMs - 3 * DAY_MS,
      updatedAt: baseMs - 12 * HOUR_MS,
    });
  }

  // Completed mixed gram + pcs order to test impact unit conversion & non-imputation
  if (organic && wood) {
    orders.push({
      id: "ORD-2026-003",
      sellerId: "seller-1",
      sellerName: "UD Konveksi & Kayu Jaya",
      buyerId: "buyer-1",
      buyerName: "Siti Rahmawati",
      buyerPhone: "081398765432",
      city: DEMO_CITY,
      items: [
        {
          id: "oi-3a",
          materialId: organic.id,
          sellerId: organic.sellerId,
          sellerName: organic.sellerName,
          materialName: organic.name,
          category: organic.category,
          imageUrl: organic.imageUrls[0],
          quantity: 500,
          unit: "gram",
          pricePerUnit: 10,
          minimumOrder: 100,
          availableStock: 2000,
          city: organic.city,
          status: organic.status,
          expiresAt: organic.expiresAt,
        },
        {
          id: "oi-3b",
          materialId: wood.id,
          sellerId: wood.sellerId,
          sellerName: wood.sellerName,
          materialName: wood.name,
          category: wood.category,
          imageUrl: wood.imageUrls[0],
          quantity: 5,
          unit: "pcs",
          pricePerUnit: wood.pricePerUnit,
          minimumOrder: wood.minimumOrder,
          availableStock: wood.quantity,
          city: wood.city,
          status: wood.status,
          expiresAt: wood.expiresAt,
        },
      ],
      subtotal: 25000,
      deliveryFee: 0,
      total: 25000,
      deliveryMethod: "pickup",
      pickupSchedule: "Sudah diambil",
      paymentMethodId: "demo_cod_pickup",
      paymentMethodLabel: "SIMULASI — tidak ada transfer uang",
      paymentMode: "simulated",
      status: "completed",
      paymentStatus: "paid",
      timeline: [
        { key: "created", label: "Pesanan dibuat", at: baseMs - 10 * DAY_MS, actorRole: "buyer" },
        { key: "completed", label: "Dikonfirmasi diterima pembeli", at: baseMs - 9 * DAY_MS, actorRole: "buyer" },
      ],
      createdAt: baseMs - 10 * DAY_MS,
      updatedAt: baseMs - 9 * DAY_MS,
    });
  }

  // Cancelled order (must be excluded from impact revenue & weight)
  if (textile) {
    orders.push({
      id: "ORD-2026-004",
      sellerId: "seller-1",
      sellerName: "UD Konveksi & Kayu Jaya",
      buyerId: "buyer-1",
      buyerName: "Siti Rahmawati",
      buyerPhone: "081398765432",
      city: DEMO_CITY,
      items: [
        {
          id: "oi-4",
          materialId: textile.id,
          sellerId: textile.sellerId,
          sellerName: textile.sellerName,
          materialName: textile.name,
          category: textile.category,
          imageUrl: textile.imageUrls[0],
          quantity: 2,
          unit: "kg",
          pricePerUnit: textile.pricePerUnit,
          minimumOrder: textile.minimumOrder,
          availableStock: textile.quantity,
          city: textile.city,
          status: textile.status,
          expiresAt: textile.expiresAt,
        },
      ],
      subtotal: 30000,
      deliveryFee: 0,
      total: 30000,
      deliveryMethod: "pickup",
      pickupSchedule: "Dibatalkan",
      paymentMethodId: "demo_va",
      paymentMethodLabel: "SIMULASI — tidak ada transfer uang",
      paymentMode: "simulated",
      status: "cancelled",
      paymentStatus: "refunded",
      cancelReason: "Ubah rencana pembelian (fixture pembatalan).",
      timeline: [
        { key: "created", label: "Pesanan dibuat", at: baseMs - 5 * DAY_MS, actorRole: "buyer" },
        { key: "cancelled", label: "Dibatalkan pembeli", at: baseMs - 5 * DAY_MS + HOUR_MS, actorRole: "buyer" },
      ],
      createdAt: baseMs - 5 * DAY_MS,
      updatedAt: baseMs - 5 * DAY_MS + HOUR_MS,
    });
  }

  return orders;
}

export function createDemoTransactions(baseMs = DEMO_BASE_MS): TransactionVM[] {
  return [
    {
      id: "TRX-2026-002",
      orderId: "ORD-2026-002",
      sellerId: "seller-1",
      buyerName: "Siti Rahmawati",
      materialSummary: "Potongan Kain Katun & Linen Bersih (3 kg)",
      grossAmount: 45000,
      deliveryFee: 15000,
      netAmount: 45000,
      status: "settled",
      createdAt: baseMs - 12 * HOUR_MS,
    },
    {
      id: "TRX-2026-003",
      orderId: "ORD-2026-003",
      sellerId: "seller-1",
      buyerName: "Siti Rahmawati",
      materialSummary: "Sisa Sayur & Buah (500 gram), Bilah Kayu (5 pcs)",
      grossAmount: 25000,
      deliveryFee: 0,
      netAmount: 25000,
      status: "settled",
      createdAt: baseMs - 9 * DAY_MS,
    },
    {
      id: "TRX-2026-001",
      orderId: "ORD-2026-001",
      sellerId: "seller-1",
      buyerName: "Siti Rahmawati",
      materialSummary: "Bilah Kayu Jati Belanda Nonstruktural (5 pcs)",
      grossAmount: 20000,
      deliveryFee: 0,
      netAmount: 20000,
      status: "pending",
      createdAt: baseMs - 3 * HOUR_MS,
    },
    {
      id: "TRX-2026-004",
      orderId: "ORD-2026-004",
      sellerId: "seller-1",
      buyerName: "Siti Rahmawati",
      materialSummary: "Potongan Kain Katun & Linen Bersih (2 kg)",
      grossAmount: 30000,
      deliveryFee: 0,
      netAmount: 30000,
      status: "cancelled",
      createdAt: baseMs - 5 * DAY_MS,
    },
  ];
}

export function createDemoNotifications(baseMs = DEMO_BASE_MS): NotificationVM[] {
  return [
    {
      id: "notif-1",
      userId: "seller-1",
      title: "Pesanan baru menunggu konfirmasi",
      body: "Pesanan ORD-2026-001 (5 pcs Bilah Kayu) menunggu konfirmasi penjual (SIMULASI).",
      href: "/seller/orders/ORD-2026-001",
      read: false,
      createdAt: baseMs - 3 * HOUR_MS,
    },
    {
      id: "notif-2",
      userId: "seller-1",
      title: "Permintaan revisi listing",
      body: "Kardus & Serbuk Kayu Campur memerlukan pernyataan perlakuan kimia kayu.",
      href: "/seller/materials/mat-revision-1",
      read: false,
      createdAt: baseMs - DAY_MS,
    },
    {
      id: "notif-3",
      userId: "buyer-1",
      title: "Pesanan siap diproses penjual",
      body: "Pesanan ORD-2026-001 menunggu konfirmasi dari UD Konveksi & Kayu Jaya.",
      href: "/buyer/orders/ORD-2026-001",
      read: false,
      createdAt: baseMs - 3 * HOUR_MS,
    },
  ];
}

export function createDemoReports(baseMs = DEMO_BASE_MS): ReportVM[] {
  return [
    {
      id: "REP-2026-001",
      reporterId: "buyer-1",
      reporterName: "Siti Rahmawati",
      targetType: "material",
      targetId: "mat-pending-incomplete",
      targetLabel: "Serpihan Plastik Campuran (Bukti Belum Lengkap)",
      reason: "Mohon kejelasan jenis resin plastik sebelum bisa dibeli perajin.",
      status: "open",
      createdAt: baseMs - HOUR_MS,
    },
  ];
}

export function createDemoAuditLogs(baseMs = DEMO_BASE_MS): AuditLogVM[] {
  return [
    {
      id: "AUD-1",
      actorId: "admin-1",
      actorName: "Moderator SABER",
      actorRole: "admin",
      action: "APPROVE_DEMO_LISTING",
      entityType: "material",
      entityId: "mat-textile-1",
      reason: "Bukti penjual lengkap, deklarasi tercatat, dan tidak ada pemicu kebijakan.",
      createdAt: baseMs - 2 * DAY_MS,
    },
    {
      id: "AUD-2",
      actorId: "admin-1",
      actorName: "Moderator SABER",
      actorRole: "admin",
      action: "REQUEST_REVISION",
      entityType: "material",
      entityId: "mat-revision-1",
      reason: "Pernyataan perlakuan kimia kayu belum diisi.",
      createdAt: baseMs - DAY_MS,
    },
  ];
}
