import { v } from "convex/values";
import { materialCategories } from "../../src/lib/materials";

export const userRole = v.union(
  v.literal("buyer"),
  v.literal("seller"),
  v.literal("admin"),
);

export const userStatus = v.union(
  v.literal("active"),
  v.literal("suspended"),
);

export const saberCategory = v.union(
  v.literal("organik"),
  v.literal("kain"),
  v.literal("kayu"),
  v.literal("kardus"),
  v.literal("plastik"),
);

export const aiDetectedCategory = v.union(
  saberCategory,
  v.literal("tidak_dikenali"),
);

export const materialCharacteristic = v.union(
  v.literal("cepat_rusak"),
  v.literal("kering_tahan_lama"),
);

export const materialCondition = v.union(
  v.literal("segar"),
  v.literal("kering"),
  v.literal("lembap"),
  v.literal("basah"),
  v.literal("tampak_busuk"),
  v.literal("tidak_jelas"),
);

export const materialCleanliness = v.union(
  v.literal("bersih"),
  v.literal("ada_noda"),
  v.literal("kotor_berat"),
  v.literal("tidak_jelas"),
);

export const hazardFlag = v.union(
  v.literal("kemasan_b3"),
  v.literal("limbah_medis"),
  v.literal("pembusukan_atau_jamur_berat"),
  v.literal("benda_tajam_atau_logam"),
  v.literal("bekas_kemasan_berbahaya"),
  v.literal("barang_ilegal"),
  v.literal("tidak_ada"),
);

export const aiConfidenceLevel = v.union(
  v.literal("rendah"),
  v.literal("sedang"),
  v.literal("tinggi"),
);

export const deliveryMethod = v.union(
  v.literal("pickup"),
  v.literal("kurir_lokal"),
  v.literal("ekspedisi_antarkota"),
);

export const saberListingStatus = v.union(
  v.literal("draf"),
  v.literal("menunggu_analisis"),
  v.literal("menunggu_verifikasi"),
  v.literal("terbit"),
  v.literal("perlu_revisi"),
  v.literal("ditolak"),
  v.literal("habis"),
  v.literal("kedaluwarsa"),
  v.literal("ditarik"),
);

export const aiProcessingStatus = v.union(
  v.literal("belum"),
  v.literal("memproses"),
  v.literal("selesai"),
  v.literal("tertunda"),
  v.literal("dilewati"),
);

export const safetyDecision = v.union(
  v.literal("lolos_awal"),
  v.literal("tinjau_prioritas"),
  v.literal("diblokir"),
);

export const blacklistSignal = v.union(
  v.literal("tidak_ada"),
  v.literal("diduga_atau_belum_jelas"),
  v.literal("ada"),
);

export const blacklistChecklist = v.object({
  kemasan_b3: v.optional(blacklistSignal),
  limbah_medis: v.optional(blacklistSignal),
  pembusukan_atau_jamur_berat: v.optional(blacklistSignal),
  benda_tajam_atau_logam: v.optional(blacklistSignal),
  bekas_kemasan_berbahaya: v.optional(blacklistSignal),
  barang_ilegal: v.optional(blacklistSignal),
});

export const aiClassifierResult = v.object({
  provider: v.union(
    v.literal("gemini"),
    v.literal("onnx_client"),
    v.literal("cache"),
    v.literal("rule_fallback"),
  ),
  modelName: v.string(),
  kategori_material: aiDetectedCategory,
  jenis_bahan: v.string(),
  kondisi: materialCondition,
  kebersihan: materialCleanliness,
  tanda_bahaya: v.array(hazardFlag),
  bukan_bahan_sisa: v.boolean(),
  keyakinan: aiConfidenceLevel,
  confidenceScore: v.optional(v.number()),
  alasan: v.string(),
  pertanyaan_lanjutan: v.array(v.string()),
  analyzedAt: v.number(),
});

export const upcyclingIdea = v.object({
  nama_produk: v.string(),
  tingkat_kesulitan: v.union(
    v.literal("mudah"),
    v.literal("sedang"),
    v.literal("sulit"),
  ),
  alat_atau_proses: v.array(v.string()),
  catatan_keamanan: v.string(),
  perkiraan_nilai_tambah: v.string(),
});

export const upcyclingCache = v.object({
  provider: v.union(
    v.literal("gemini"),
    v.literal("rule_engine"),
    v.literal("cache"),
  ),
  disclaimer: v.string(),
  ide: v.array(upcyclingIdea),
  generatedAt: v.number(),
});

export const clientOnnxAnalysis = v.object({
  modelVersion: v.string(),
  status: v.union(v.literal("completed"), v.literal("needs_review"), v.literal("error")),
  predictedCategory: v.optional(
    v.union(...materialCategories.map((category) => v.literal(category))),
  ),
  confidence: v.optional(v.number()),
  scores: v.optional(v.array(v.object({
    category: v.union(...materialCategories.map((category) => v.literal(category))),
    confidence: v.number(),
  }))),
  provider: v.optional(v.union(v.literal("wasm"), v.literal("webgpu"), v.literal("gemini"))),
  inferenceMs: v.optional(v.number()),
  analyzedAt: v.number(),
});

export const orderStatus = v.union(
  v.literal("dibuat"),
  v.literal("dibayar"),
  v.literal("disiapkan"),
  v.literal("siap"),
  v.literal("selesai"),
  v.literal("dibatalkan"),
  v.literal("kedaluwarsa_bayar"),
);

export const sellerVerificationStatus = v.union(
  v.literal("menunggu_verifikasi"),
  v.literal("disetujui"),
  v.literal("ditolak"),
);

export const adminDecision = v.union(
  v.literal("setujui"),
  v.literal("minta_revisi"),
  v.literal("tolak"),
  v.literal("tarik"),
  v.literal("tangguhkan_user"),
  v.literal("aktifkan_user"),
  v.literal("setujui_seller"),
  v.literal("tolak_seller"),
);

export const reportTargetType = v.union(
  v.literal("listing"),
  v.literal("order"),
  v.literal("user"),
);

export const reportStatus = v.union(
  v.literal("terbuka"),
  v.literal("selesai"),
  v.literal("ditolak"),
);
