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
import { materialModelVersion, type SellerCategory } from "../lib/materials";
import type {
  AuditLogVM,
  CartItemVM,
  MaterialVM,
  NotificationVM,
  OrderVM,
  ReportVM,
  ReviewerReportRecord,
  TransactionVM,
  UserVM,
} from "../types/domain";

export const DEMO_BASE_MS = Date.UTC(2026, 11, 4, 1, 0, 0);
const DAY_MS = 86_400_000;

function makeSvgPlaceholder(label: string, bg: string, fg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="${bg}"/><rect x="24" y="24" width="592" height="352" rx="16" fill="none" stroke="${fg}" stroke-width="2" stroke-dasharray="8 8"/><text x="320" y="195" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="600" fill="${fg}">${label}</text><text x="320" y="230" text-anchor="middle" font-family="sans-serif" font-size="14" fill="${fg}">Foto Simulasi Lokal SisaJadi</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const categoryPlaceholderImages: Record<SellerCategory, string> = {
  textile: makeSvgPlaceholder("Tekstil Sisa Produksi", "#f4f4f5", "#27272a"),
  wood: makeSvgPlaceholder("Kayu Sisa Produksi", "#f5f5f4", "#44403c"),
  plastic: makeSvgPlaceholder("Plastik Sisa Produksi", "#f1f5f9", "#334155"),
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
      email: "seller@sisajadi.demo",
      phone: "081234567890",
      profileCompleted: true,
      status: "active",
      businessName: "UD Konveksi & Kayu Jaya",
      picName: "Budi Santoso",
      city: "Semarang",
      address: "Jl. Industri Raya No. 18, Genuk, Semarang",
      operationalHours: "Senin–Sabtu 08.00–16.00 WIB",
      description: "UMKM konveksi dan pertukangan ringan yang menyalurkan kain perca, serbuk, dan potongan kayu bersih.",
    },
    {
      id: "buyer-1",
      role: "buyer",
      name: "Siti Rahmawati",
      email: "buyer@sisajadi.demo",
      phone: "081398765432",
      profileCompleted: true,
      status: "active",
      buyerType: "perajin",
      businessName: "Kreasi Daur Ulang Nusantara",
      city: "Semarang",
      address: "Jl. Pandanaran II No. 45, Semarang Selatan",
      materialInterests: ["textile", "wood", "plastic"],
    },
    {
      id: "buyer-new",
      role: "buyer",
      name: "Rina Pengrajin",
      email: "buyer-baru@sisajadi.demo",
      phone: "085711223344",
      profileCompleted: false,
      status: "active",
    },
    {
      id: "buyer-suspended",
      role: "buyer",
      name: "Akun Ditangguhkan Demo",
      email: "suspended@sisajadi.demo",
      phone: "081900001111",
      profileCompleted: true,
      status: "suspended",
      buyerType: "individu",
      city: "Semarang",
      address: "Semarang Barat",
      suspensionReason: "Simulasi akun ditangguhkan untuk pengujian penolakan login.",
    },
    {
      id: "admin-1",
      role: "admin",
      name: "Moderator SisaJadi",
      email: "admin@sisajadi.demo",
      phone: "081122334455",
      profileCompleted: true,
      status: "active",
    },
  ];
}

function buildMaterial(
  base: Omit<MaterialVM, "intelligence" | "sellerCorrected"> & { sellerCorrected?: boolean | null },
): MaterialVM {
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
  return {
    ...base,
    sellerCorrected: base.sellerCorrected ?? intelligence.sellerCorrected,
    intelligence,
  };
}

export function createDemoMaterials(): MaterialVM[] {
  const policyVersion = materialSafetyPolicy.version;
  return [
    buildMaterial({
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
      city: "Semarang",
      pickupAddress: "Gudang B, Jl. Industri Raya No. 18, Genuk, Semarang",
      availableHours: "Senin–Sabtu 08.00–16.00 WIB",
      deliveryMethods: ["pickup", "local_courier"],
      status: "published",
      expiresAt: DEMO_BASE_MS + 14 * DAY_MS,
      createdAt: DEMO_BASE_MS - 5 * DAY_MS,
      updatedAt: DEMO_BASE_MS - 4 * DAY_MS,
      conditionNote: "Kering, bersih, tersimpan dalam karung tertutup di ruang kering.",
      intendedUse: "textile_craft",
      approvedPolicyVersion: policyVersion,
      analysis: {
        status: "completed",
        modelVersion: materialModelVersion,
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
        analyzedAt: DEMO_BASE_MS - 5 * DAY_MS,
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
    }),
    buildMaterial({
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
      city: "Semarang",
      pickupAddress: "Workshop Kayu, Jl. Industri Raya No. 18, Genuk, Semarang",
      availableHours: "Senin–Sabtu 08.00–16.00 WIB",
      deliveryMethods: ["pickup", "local_courier"],
      status: "published",
      expiresAt: DEMO_BASE_MS + 20 * DAY_MS,
      createdAt: DEMO_BASE_MS - 6 * DAY_MS,
      updatedAt: DEMO_BASE_MS - 5 * DAY_MS,
      conditionNote: "Kering, tidak berpelitur/kimia, terdapat retak ringan di sebagian ujung.",
      intendedUse: "wood_non_structural_craft",
      approvedPolicyVersion: policyVersion,
      sellerReport: {
        origin: "Sisa pemotongan bilah furnitur ringan",
        materialSubtype: "pinus",
        moisture: "dry",
        storageConditions: "protected",
        storageDays: 5,
        chemicalTreatment: false,
        observations: cleanObservations({ physical_damage: "observed" }),
        risks: allFalseRisks(),
      },
      adminNote: "Catatan: tidak direkomendasikan untuk furnitur penahan beban karena retak ujung.",
      version: 2,
    }),
    buildMaterial({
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
      city: "Semarang",
      pickupAddress: "Gudang Sortir, Jl. Industri Raya No. 18, Genuk, Semarang",
      availableHours: "Senin–Jumat 09.00–15.00 WIB",
      deliveryMethods: ["pickup"],
      status: "published",
      expiresAt: DEMO_BASE_MS + 10 * DAY_MS,
      createdAt: DEMO_BASE_MS - 4 * DAY_MS,
      updatedAt: DEMO_BASE_MS - 3 * DAY_MS,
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
    }),
    buildMaterial({
      id: "mat-organic-1",
      sellerId: "seller-1",
      sellerName: "UD Konveksi & Kayu Jaya",
      name: "Sisa Sayur & Buah Pasar Bersih (Harian)",
      description:
        "Sisa sortir sayuran hijau dan kulit buah segar dari dapur katering, bebas minyak goreng dan plastik pembungkus.",
      category: "organic",
      subtype: "produce_scraps",
      imageUrls: [categoryPlaceholderImages.organic],
      quantity: 15,
      unit: "kg",
      pricePerUnit: 2500,
      minimumOrder: 2,
      city: "Semarang",
      pickupAddress: "Area Kompos Katering, Semarang Tengah",
      availableHours: "Setiap hari 07.00–12.00 WIB",
      deliveryMethods: ["pickup", "local_courier"],
      status: "published",
      expiresAt: DEMO_BASE_MS + 2 * DAY_MS,
      createdAt: DEMO_BASE_MS - 1 * DAY_MS,
      updatedAt: DEMO_BASE_MS - 1 * DAY_MS,
      conditionNote: "Agak lembap alami, baru disimpan 1 hari di wadah tertutup.",
      intendedUse: "composting",
      approvedPolicyVersion: policyVersion,
      sellerReport: {
        origin: "Sisa persiapan dapur katering nabati",
        materialSubtype: "produce_scraps",
        moisture: "damp",
        storageConditions: "protected",
        storageDays: 1,
        observations: cleanObservations(),
        risks: allFalseRisks(),
      },
      adminNote: "Masa aktif singkat (2 hari) karena bahan organik segar.",
      version: 2,
    }),
    buildMaterial({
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
      city: "Semarang",
      pickupAddress: "Jl. Industri Raya No. 18, Genuk, Semarang",
      availableHours: "Senin–Sabtu 08.00–16.00 WIB",
      deliveryMethods: ["pickup", "local_courier"],
      status: "pending_review",
      expiresAt: DEMO_BASE_MS + 21 * DAY_MS,
      createdAt: DEMO_BASE_MS - 10_800_000,
      updatedAt: DEMO_BASE_MS - 10_800_000,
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
    }),
    buildMaterial({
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
      city: "Semarang",
      pickupAddress: "Jl. Industri Raya No. 18, Genuk, Semarang",
      availableHours: "Senin–Sabtu 08.00–16.00 WIB",
      deliveryMethods: ["pickup"],
      status: "pending_review",
      expiresAt: DEMO_BASE_MS + 14 * DAY_MS,
      createdAt: DEMO_BASE_MS - 7_200_000,
      updatedAt: DEMO_BASE_MS - 7_200_000,
      conditionNote: "Botol kaca utuh sudah dicuci.",
      analysis: {
        status: "completed",
        modelVersion: materialModelVersion,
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
        analyzedAt: DEMO_BASE_MS - 7_200_000,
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
    }),
    buildMaterial({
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
      city: "Semarang",
      pickupAddress: "Jl. Industri Raya No. 18, Genuk, Semarang",
      availableHours: "Senin–Sabtu 08.00–16.00 WIB",
      deliveryMethods: ["pickup"],
      status: "pending_review",
      expiresAt: DEMO_BASE_MS + 12 * DAY_MS,
      createdAt: DEMO_BASE_MS - 5_400_000,
      updatedAt: DEMO_BASE_MS - 5_400_000,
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
    }),
    buildMaterial({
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
      city: "Semarang",
      pickupAddress: "Jl. Industri Raya No. 18, Genuk, Semarang",
      availableHours: "Senin–Sabtu 08.00–16.00 WIB",
      deliveryMethods: ["pickup"],
      status: "pending_review",
      expiresAt: DEMO_BASE_MS + 7 * DAY_MS,
      createdAt: DEMO_BASE_MS - 3_600_000,
      updatedAt: DEMO_BASE_MS - 3_600_000,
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
    }),
    buildMaterial({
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
      city: "Semarang",
      pickupAddress: "Jl. Industri Raya No. 18, Genuk, Semarang",
      availableHours: "Senin–Sabtu 08.00–16.00 WIB",
      deliveryMethods: ["pickup"],
      status: "revision_required",
      expiresAt: DEMO_BASE_MS + 15 * DAY_MS,
      createdAt: DEMO_BASE_MS - 3 * DAY_MS,
      updatedAt: DEMO_BASE_MS - 1 * DAY_MS,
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
    }),
    buildMaterial({
      id: "mat-expired-1",
      sellerId: "seller-1",
      sellerName: "UD Konveksi & Kayu Jaya",
      name: "Ampas Kopi Seduhan Kafe (Kedaluwarsa)",
      description: "Listing contoh dengan masa aktif yang sudah lewat untuk memverifikasi penonaktifan checkout.",
      category: "organic",
      subtype: "coffee_grounds",
      imageUrls: [categoryPlaceholderImages.organic],
      quantity: 5,
      unit: "kg",
      pricePerUnit: 2000,
      minimumOrder: 1,
      city: "Semarang",
      pickupAddress: "Semarang Tengah",
      availableHours: "08.00–12.00 WIB",
      deliveryMethods: ["pickup"],
      status: "expired",
      expiresAt: DEMO_BASE_MS - 2 * DAY_MS,
      createdAt: DEMO_BASE_MS - 8 * DAY_MS,
      updatedAt: DEMO_BASE_MS - 2 * DAY_MS,
      conditionNote: "Sudah melewati masa aktif 48 jam.",
      intendedUse: "composting",
      approvedPolicyVersion: policyVersion,
      sellerReport: {
        origin: "Kedai kopi lokal",
        materialSubtype: "coffee_grounds",
        moisture: "damp",
        storageConditions: "protected",
        storageDays: 2,
        observations: cleanObservations(),
        risks: allFalseRisks(),
      },
      version: 2,
    }),
    buildMaterial({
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
      city: "Semarang",
      pickupAddress: "Jl. Industri Raya No. 18, Genuk, Semarang",
      availableHours: "08.00–16.00 WIB",
      deliveryMethods: ["pickup", "local_courier"],
      status: "sold_out",
      expiresAt: DEMO_BASE_MS + 10 * DAY_MS,
      createdAt: DEMO_BASE_MS - 7 * DAY_MS,
      updatedAt: DEMO_BASE_MS - 1 * DAY_MS,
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
    }),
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

export function createDemoOrders(materials: MaterialVM[]): OrderVM[] {
  const wood = materials.find((item) => item.id === "mat-wood-1");
  const textile = materials.find((item) => item.id === "mat-textile-1");
  const orders: OrderVM[] = [];
  if (wood) {
    orders.push({
      id: "ORD-2026-001",
      sellerId: "seller-1",
      sellerName: "UD Konveksi & Kayu Jaya",
      buyerId: "buyer-1",
      buyerName: "Siti Rahmawati",
      buyerPhone: "081398765432",
      city: "Semarang",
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
      pickupSchedule: "Besok, 10.00 WIB di Workshop Genuk",
      paymentMethodId: "demo_va",
      paymentMethodLabel: "Simulasi Pembayaran Demo (Non-Transaksi Nyata)",
      status: "paid",
      paymentStatus: "paid",
      timeline: [
        { key: "created", label: "Pesanan dibuat", at: DEMO_BASE_MS - 14_400_000, actorRole: "buyer" },
        { key: "paid", label: "Pembayaran disimulasikan terbayar (demo)", at: DEMO_BASE_MS - 14_000_000, actorRole: "system" },
      ],
      createdAt: DEMO_BASE_MS - 14_400_000,
      updatedAt: DEMO_BASE_MS - 14_000_000,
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
      city: "Semarang",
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
      deliveryFee: 12000,
      total: 57000,
      deliveryMethod: "local_courier",
      deliveryAddress: "Jl. Pandanaran II No. 45, Semarang Selatan",
      paymentMethodId: "demo_va",
      paymentMethodLabel: "Simulasi Pembayaran Demo (Non-Transaksi Nyata)",
      status: "completed",
      paymentStatus: "paid",
      timeline: [
        { key: "created", label: "Pesanan dibuat", at: DEMO_BASE_MS - 3 * DAY_MS, actorRole: "buyer" },
        { key: "paid", label: "Pembayaran disimulasikan terbayar (demo)", at: DEMO_BASE_MS - 3 * DAY_MS + 60_000, actorRole: "system" },
        { key: "accepted", label: "Diterima penjual", at: DEMO_BASE_MS - 2 * DAY_MS, actorRole: "seller" },
        { key: "handed_over", label: "Diserahkan ke kurir lokal", at: DEMO_BASE_MS - DAY_MS, actorRole: "seller" },
        { key: "completed", label: "Dikonfirmasi diterima pembeli", at: DEMO_BASE_MS - 43_200_000, actorRole: "buyer" },
      ],
      createdAt: DEMO_BASE_MS - 3 * DAY_MS,
      updatedAt: DEMO_BASE_MS - 43_200_000,
    });
  }
  return orders;
}

export function createDemoTransactions(): TransactionVM[] {
  return [
    {
      id: "TRX-2026-002",
      orderId: "ORD-2026-002",
      sellerId: "seller-1",
      buyerName: "Siti Rahmawati",
      materialSummary: "Potongan Kain Katun & Linen Bersih (3 kg)",
      grossAmount: 45000,
      deliveryFee: 12000,
      netAmount: 45000,
      status: "settled",
      createdAt: DEMO_BASE_MS - 43_200_000,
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
      createdAt: DEMO_BASE_MS - 14_000_000,
    },
  ];
}

export function createDemoNotifications(): NotificationVM[] {
  return [
    {
      id: "notif-1",
      userId: "seller-1",
      title: "Pesanan baru menunggu konfirmasi",
      body: "Pesanan ORD-2026-001 (5 pcs Bilah Kayu) telah disimulasikan terbayar.",
      href: "/seller/orders/ORD-2026-001",
      read: false,
      createdAt: DEMO_BASE_MS - 14_000_000,
    },
    {
      id: "notif-2",
      userId: "seller-1",
      title: "Permintaan revisi listing",
      body: "Kardus & Serbuk Kayu Campur memerlukan pernyataan perlakuan kimia kayu.",
      href: "/seller/materials/mat-revision-1",
      read: false,
      createdAt: DEMO_BASE_MS - DAY_MS,
    },
    {
      id: "notif-3",
      userId: "buyer-1",
      title: "Pesanan siap diproses penjual",
      body: "Pesanan ORD-2026-001 menunggu konfirmasi dari UD Konveksi & Kayu Jaya.",
      href: "/buyer/orders/ORD-2026-001",
      read: false,
      createdAt: DEMO_BASE_MS - 14_000_000,
    },
  ];
}

export function createDemoReports(): ReportVM[] {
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
      createdAt: DEMO_BASE_MS - 3_600_000,
    },
  ];
}

export function createDemoAuditLogs(): AuditLogVM[] {
  return [
    {
      id: "AUD-1",
      actorId: "admin-1",
      actorName: "Moderator SisaJadi",
      actorRole: "admin",
      action: "APPROVE_DEMO_LISTING",
      entityType: "material",
      entityId: "mat-textile-1",
      reason: "Bukti penjual lengkap dan tidak ada pemicu kebijakan.",
      createdAt: DEMO_BASE_MS - 4 * DAY_MS,
    },
    {
      id: "AUD-2",
      actorId: "admin-1",
      actorName: "Moderator SisaJadi",
      actorRole: "admin",
      action: "REQUEST_REVISION",
      entityType: "material",
      entityId: "mat-revision-1",
      reason: "Pernyataan perlakuan kimia kayu belum diisi.",
      createdAt: DEMO_BASE_MS - DAY_MS,
    },
  ];
}
