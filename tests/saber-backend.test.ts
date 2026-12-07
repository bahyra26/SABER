import assert from "node:assert/strict";
import { test } from "node:test";
import type { FunctionArgs } from "convex/server";
import type { ActionCtx, MutationCtx } from "../convex/_generated/server";
import type { api } from "../convex/_generated/api";
import {
  CATEGORY_RULES,
  HOUR_MS,
  buildRuleBasedUpcyclingIdeas,
  canTransitionListing,
  canTransitionOrder,
  computeDeliveryOptions,
  evaluateListingSafety,
  isSameCity,
  mapLegacyCategoryToSaber,
  resolveCategoryTtlHours,
  sanitizeClassifierOutput,
  sanitizeDeliveryMethods,
  shouldRevealSellerContact,
  toKilograms,
} from "../convex/lib/rules";
import {
  constantTimeEqualHex,
  generateOtpCode,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from "../convex/lib/security";
import { analyzeMaterial, type AnalyzeMaterialOutput } from "../convex/ai";
import { saveDraft, createAndSubmit } from "../convex/listings";
import { saveAiResultOnListing } from "../convex/aiInternal";
import { approveMaterial } from "../convex/admin";
import { materialModelVersion } from "../src/lib/materials";
import { assessClassification, type ClassificationEvidence } from "../src/lib/ai/classification-policy";

function onnxEvidence(probabilities: number[], status: ClassificationEvidence["status"] = "completed") {
  const labels = ["organic", "paper", "plastic", "textile", "wood"] as const;
  const scores = labels.map((category, index) => ({ category, confidence: probabilities[index] }));
  const winner = [...scores].sort((a, b) => b.confidence - a.confidence)[0];
  return { modelVersion: materialModelVersion, status, predictedCategory: winner.category, confidence: winner.confidence, scores };
}

test("Classification abstains for similar scores, weak confidence, incomplete or invalid evidence", () => {
  const confident = onnxEvidence([0.01, 0.96, 0.01, 0.01, 0.01]);
  assert.equal(assessClassification(confident).status, "completed");
  assert.equal(assessClassification(onnxEvidence([0.2, 0.2, 0.2, 0.2, 0.2])).reason, "similar_scores");
  assert.equal(assessClassification(onnxEvidence([0.02, 0.48, 0.46, 0.02, 0.02])).reason, "similar_scores");
  assert.equal(assessClassification(onnxEvidence([0.1, 0.6, 0.1, 0.1, 0.1])).reason, "low_confidence");
  assert.equal(assessClassification({ ...confident, scores: undefined }).reason, "missing_scores");
  assert.equal(assessClassification({ ...confident, modelVersion: "unregistered-model" }).reason, "unsupported_model");
  assert.equal(assessClassification({ ...confident, status: "needs_review" }).reason, "manual_review");
  assert.equal(assessClassification({ ...confident, status: "error" }).reason, "model_error");
  for (const scores of [[], confident.scores.slice(1), [...confident.scores.slice(1), confident.scores[1]],
    confident.scores.map((score) => ({ ...score, confidence: NaN }))]) {
    assert.equal(assessClassification({ ...confident, scores }).reason, "invalid_scores");
  }
  assert.equal(assessClassification({ ...confident, predictedCategory: "wood" }).reason, "invalid_scores");
  assert.equal(assessClassification({ ...confident, confidence: Infinity }).reason, "invalid_scores");
  const legacy = { ...confident, modelVersion: "material-classifier-phase210-v1", confidence: 0.97,
    scores: confident.scores.filter((score) => score.category !== "paper")
      .map((score) => ({ ...score, confidence: score.category === "organic" ? 0.97 : 0.01 })),
    predictedCategory: "organic" as const };
  assert.equal(assessClassification(legacy).status, "completed");
});

const registeredAnalysis = analyzeMaterial as typeof analyzeMaterial & {
  _handler: (ctx: ActionCtx, args: FunctionArgs<typeof api.ai.analyzeMaterial>) => Promise<AnalyzeMaterialOutput>;
};

const onnxCategories = [
  ["organic", "organik"],
  ["paper", "kardus"],
  ["plastic", "plastik"],
  ["textile", "kain"],
  ["wood", "kayu"],
] as const;

test("All five ONNX categories map to SABER without losing paper/cardboard", () => {
  for (const [category, expected] of onnxCategories) {
    assert.equal(mapLegacyCategoryToSaber(category), expected);
  }
  assert.equal(mapLegacyCategoryToSaber(), "tidak_dikenali");
});

test("AI actions and listing writes accept the five-class ONNX category contract", () => {
  for (const fn of [analyzeMaterial, saveDraft, createAndSubmit, saveAiResultOnListing]) {
    const args = JSON.parse((fn as unknown as { exportArgs(): string }).exportArgs());
    const category = args.value.clientOnnxAnalysis.fieldType.value.predictedCategory.fieldType;
    assert.deepEqual(category.value.map((entry: { value: string }) => entry.value).sort(),
      onnxCategories.map(([label]) => label).sort());
  }
});

test("SABER analysis forwards all five ONNX results to listing persistence without approving safety", async () => {
  const previousMode = process.env.AI_MODE;
  process.env.AI_MODE = "cache";
  try {
    for (const [predictedCategory, expected] of onnxCategories) {
      const writes: unknown[] = [];
      const ctx = {
        runMutation: async (_reference: unknown, args: unknown) => {
          writes.push(args);
          return { remaining: 14 };
        },
      } as unknown as ActionCtx;
      const args = {
        sessionToken: "test-session",
        listingId: "test-listing" as NonNullable<FunctionArgs<typeof api.ai.analyzeMaterial>["listingId"]>,
        clientOnnxAnalysis: {
          modelVersion: materialModelVersion,
          status: "completed" as const,
          predictedCategory,
          confidence: 0.95,
          scores: onnxCategories.map(([category]) => ({ category, confidence: category === predictedCategory ? 0.95 : 0.0125 })),
          provider: "wasm" as const,
          inferenceMs: 30,
          analyzedAt: 1000,
        },
      };
      const result = await registeredAnalysis._handler(ctx, args);
      assert.equal(result.aiStatus, "selesai");
      assert.equal(result.result.kategori_material, expected);
      assert.equal(result.result.provider, "onnx_client");
      assert.equal(result.result.modelName, materialModelVersion);
      assert.equal(result.result.confidenceScore, 0.95);
      assert.equal(result.result.kondisi, "tidak_jelas");
      assert.equal(result.result.kebersihan, "tidak_jelas");
      assert.equal(result.remainingQuota, 14);
      assert.deepEqual(writes, [
        { sessionToken: args.sessionToken },
        {
          listingId: args.listingId,
          aiStatus: "selesai",
          aiResult: result.result,
          clientOnnxAnalysis: args.clientOnnxAnalysis,
        },
      ]);
    }
  } finally {
    if (previousMode === undefined) delete process.env.AI_MODE;
    else process.env.AI_MODE = previousMode;
  }
});

test("SABER does not replace uncertain ONNX predictions with a seller hint or text guess", async () => {
  const previousMode = process.env.AI_MODE;
  process.env.AI_MODE = "cache";
  try {
    const uncertain = onnxEvidence([0.02, 0.48, 0.46, 0.02, 0.02]);
    const confident = onnxEvidence([0.01, 0.96, 0.01, 0.01, 0.01]);
    for (const evidence of [uncertain, { ...confident, status: "needs_review" as const },
      { ...confident, scores: undefined }, { ...confident, status: "error" as const }]) {
      const result = await registeredAnalysis._handler({
        runMutation: async () => ({ remaining: 14 }),
      } as unknown as ActionCtx, {
        sessionToken: "test-session",
        sellerTitle: "Kardus bekas pestisida",
        sellerHintCategory: "kardus",
        clientOnnxAnalysis: { ...evidence, analyzedAt: 1000 },
      });
      assert.equal(result.aiStatus, "tertunda");
      assert.equal(result.result.kategori_material, "tidak_dikenali");
      assert.equal(result.result.keyakinan, "rendah");
      assert.ok(result.result.tanda_bahaya.includes("kemasan_b3"));
    }
  } finally {
    if (previousMode === undefined) delete process.env.AI_MODE;
    else process.env.AI_MODE = previousMode;
  }
});

test("Missing declarations, uncertain predictions and out-of-scope flags require review; confirmed B3 still blocks", () => {
  const clearChecklist = {
    kemasan_b3: "tidak_ada", limbah_medis: "tidak_ada", pembusukan_atau_jamur_berat: "tidak_ada",
    benda_tajam_atau_logam: "tidak_ada", bekas_kemasan_berbahaya: "tidak_ada", barang_ilegal: "tidak_ada",
  } as const;
  const base = { category: "kardus" as const, condition: "kering" as const,
    cleanliness: "bersih" as const, declaredFreeOfProhibited: true, blacklistChecklist: clearChecklist };
  assert.equal(evaluateListingSafety(base).decision, "lolos_awal");
  assert.equal(evaluateListingSafety({ ...base, blacklistChecklist: undefined }).decision, "tinjau_prioritas");
  assert.equal(evaluateListingSafety({ ...base, blacklistChecklist: { ...clearChecklist, kemasan_b3: "diduga_atau_belum_jelas" } }).decision, "tinjau_prioritas");
  const uncertain = onnxEvidence([0.2, 0.2, 0.2, 0.2, 0.2]);
  const review = evaluateListingSafety({ ...base, clientOnnxAnalysis: uncertain });
  assert.equal(review.decision, "tinjau_prioritas");
  assert.ok(review.flags.includes("onnx_perlu_pemeriksaan"));
  assert.equal(evaluateListingSafety({ ...base, aiResult: { kategori_material: "tidak_dikenali",
    tanda_bahaya: [], bukan_bahan_sisa: false, keyakinan: "tinggi" } }).decision, "tinjau_prioritas");
  assert.equal(evaluateListingSafety({ ...base, aiResult: {
    tanda_bahaya: [], bukan_bahan_sisa: true, keyakinan: "tinggi" } }).decision, "tinjau_prioritas");
  const blocked = evaluateListingSafety({ ...base,
    clientOnnxAnalysis: onnxEvidence([0.01, 0.96, 0.01, 0.01, 0.01]),
    blacklistChecklist: { ...clearChecklist, kemasan_b3: "ada" } });
  assert.equal(blocked.decision, "diblokir");
  assert.equal(blocked.canAutoApprove, false);
});

test("Admin approval needs a recorded reason for uncertain ONNX and cannot approve declared B3", async () => {
  const listing = {
    _id: "test-listing", status: "menunggu_verifikasi", category: "kardus", condition: "kering", cleanliness: "bersih",
    declaredFreeOfProhibited: true, ttlHours: 168,
    clientOnnxAnalysis: onnxEvidence([0.02, 0.48, 0.46, 0.02, 0.02]),
    blacklistChecklist: { kemasan_b3: "tidak_ada", limbah_medis: "tidak_ada", pembusukan_atau_jamur_berat: "tidak_ada",
      benda_tajam_atau_logam: "tidak_ada", bekas_kemasan_berbahaya: "tidak_ada", barang_ilegal: "tidak_ada" },
  };
  const writes: unknown[] = [];
  const ctx = { db: {
    query: () => ({ withIndex: () => ({ unique: async () => ({ userId: "admin", expiresAt: Date.now() + 60_000 }) }) }),
    get: async (table: string) => table === "users" ? { _id: "admin", role: "admin", status: "active" } : listing,
    patch: async (...args: unknown[]) => { writes.push(args); },
    insert: async (...args: unknown[]) => { writes.push(args); },
  } } as unknown as MutationCtx;
  const registered = approveMaterial as typeof approveMaterial & {
    _handler: (ctx: MutationCtx, args: FunctionArgs<typeof api.admin.approveMaterial>) => Promise<unknown>;
  };
  const args = { sessionToken: "test-session-token-long-enough",
    listingId: "test-listing" as FunctionArgs<typeof api.admin.approveMaterial>["listingId"] };
  await assert.rejects(() => registered._handler(ctx, args), /Wajib isi alasan/);
  assert.equal(writes.length, 0);
  await registered._handler(ctx, { ...args, reason: "Bahan diperiksa langsung; kategori kardus dikonfirmasi." });
  assert.equal(writes.length, 2);
  assert.equal((writes[1] as [string, { matchedAiSuggestion: boolean }])[1].matchedAiSuggestion, false);
  writes.length = 0;
  listing.blacklistChecklist.kemasan_b3 = "ada";
  await assert.rejects(() => registered._handler(ctx, { ...args, reason: "Tetap ingin menyetujui." }), /Persetujuan diblokir/);
  assert.equal(writes.length, 0);
});

test("SABER supports all 5 categories including kardus and plastik with proper TTL defaults", () => {
  assert.deepEqual(Object.keys(CATEGORY_RULES).sort(), [
    "kain",
    "kardus",
    "kayu",
    "organik",
    "plastik",
  ]);
  assert.equal(resolveCategoryTtlHours("organik"), 48);
  assert.equal(resolveCategoryTtlHours("organik", 24), 24);
  assert.equal(resolveCategoryTtlHours("organik", 999), 48);
  assert.equal(resolveCategoryTtlHours("plastik"), 336);
  assert.equal(resolveCategoryTtlHours("kardus", 168), 168);
});

test("Indonesia-wide smart shipping restricts organik to same-city local only, while dry/plastic allow intercity", () => {
  assert.deepEqual(
    sanitizeDeliveryMethods("organik", ["pickup", "kurir_lokal", "ekspedisi_antarkota"]),
    ["pickup", "kurir_lokal"],
  );

  const organicCrossCity = computeDeliveryOptions({
    category: "organik",
    allowedMethods: ["pickup", "kurir_lokal"],
    sellerCity: "Semarang",
    sellerProvince: "Jawa Tengah",
    buyerCity: "Jakarta Selatan",
    buyerProvince: "DKI Jakarta",
    qty: 5,
    unit: "kg",
  });
  const localOpt = organicCrossCity.find((o) => o.method === "kurir_lokal");
  const intercityOpt = organicCrossCity.find((o) => o.method === "ekspedisi_antarkota");
  assert.equal(localOpt?.available, false);
  assert.equal(intercityOpt?.available, false);

  const woodCrossProvince = computeDeliveryOptions({
    category: "kayu",
    allowedMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    sellerCity: "Jepara",
    sellerProvince: "Jawa Tengah",
    buyerCity: "Jakarta Selatan",
    buyerProvince: "DKI Jakarta",
    qty: 10,
    unit: "kg",
  });
  const woodIntercity = woodCrossProvince.find((o) => o.method === "ekspedisi_antarkota");
  assert.equal(woodIntercity?.available, true);
  assert.ok((woodIntercity?.feeIdr ?? 0) > 0);

  assert.equal(isSameCity("Kota Semarang", "Semarang"), true);
  assert.equal(isSameCity("Kab. Jepara", "Jepara"), true);
  assert.equal(isSameCity("Bandung", "Surabaya"), false);
});

test("Safety guardrails block B3/decay and flag missing declarations or stale organic", () => {
  const now = Date.now();
  const staleOrganic = evaluateListingSafety({
    category: "organik",
    condition: "lembap",
    cleanliness: "bersih",
    generatedAt: now - 30 * HOUR_MS,
    now,
    declaredFreeOfProhibited: true,
  });
  assert.equal(staleOrganic.decision, "tinjau_prioritas");
  assert.ok(staleOrganic.flags.includes("organik_lebih_dari_24_jam"));
  assert.equal(staleOrganic.canAutoApprove, false);

  const hazardousPlastic = evaluateListingSafety({
    category: "plastik",
    condition: "kering",
    cleanliness: "ada_noda",
    declaredFreeOfProhibited: true,
    blacklistChecklist: { bekas_kemasan_berbahaya: "ada" },
  });
  assert.equal(hazardousPlastic.decision, "diblokir");
  assert.ok(hazardousPlastic.flags.includes("bekas_kemasan_berbahaya"));

  const aiFlagged = evaluateListingSafety({
    category: "kayu",
    condition: "kering",
    cleanliness: "bersih",
    declaredFreeOfProhibited: true,
    aiResult: {
      tanda_bahaya: ["benda_tajam_atau_logam"],
      bukan_bahan_sisa: false,
      keyakinan: "sedang",
    },
  });
  assert.equal(aiFlagged.decision, "tinjau_prioritas");
  assert.ok(aiFlagged.flags.includes("ai_benda_tajam_atau_logam"));
});

test("State machines enforce valid transitions and protect seller contact before payment", () => {
  assert.equal(canTransitionListing("draf", "menunggu_verifikasi"), true);
  assert.equal(canTransitionListing("draf", "terbit"), false);
  assert.equal(canTransitionListing("menunggu_verifikasi", "terbit"), true);
  assert.equal(canTransitionListing("kedaluwarsa", "terbit"), false);

  assert.equal(canTransitionOrder("dibuat", "dibayar"), true);
  assert.equal(canTransitionOrder("dibuat", "selesai"), false);
  assert.equal(canTransitionOrder("siap", "selesai"), true);

  assert.equal(shouldRevealSellerContact("dibuat"), false);
  assert.equal(shouldRevealSellerContact("dibatalkan"), false);
  assert.equal(shouldRevealSellerContact("kedaluwarsa_bayar"), false);
  assert.equal(shouldRevealSellerContact("dibayar"), true);
  assert.equal(shouldRevealSellerContact("selesai"), true);
});

test("AI classifier sanitizer hardens malformed or prompt-injected payloads", () => {
  const sanitized = sanitizeClassifierOutput({
    kategori_material: "hacked_category",
    jenis_bahan: "A".repeat(120),
    kondisi: "invalid",
    kebersihan: "bersih",
    tanda_bahaya: ["tidak_ada", "kemasan_b3", "unknown_flag"],
    bukan_bahan_sisa: false,
    keyakinan: "super_high",
    alasan: "B".repeat(400),
    pertanyaan_lanjutan: ["Q1", "Q2", "Q3"],
  });

  assert.equal(sanitized.kategori_material, "tidak_dikenali");
  assert.equal(sanitized.jenis_bahan.length, 60);
  assert.equal(sanitized.kondisi, "tidak_jelas");
  assert.deepEqual(sanitized.tanda_bahaya, ["kemasan_b3"]);
  assert.equal(sanitized.keyakinan, "rendah");
  assert.equal(sanitized.alasan.length, 200);
  assert.equal(sanitized.pertanyaan_lanjutan.length, 2);
});

test("Hybrid upcycling fallback produces safe ideas for all 5 categories including kardus", () => {
  for (const category of ["organik", "kain", "kayu", "kardus", "plastik"] as const) {
    const ideas = buildRuleBasedUpcyclingIdeas({
      category,
      jenisBahan: `Contoh ${category}`,
      quantity: 10,
      unit: "kg",
    });
    assert.ok(ideas.length >= 1, `Expected upcycling ideas for ${category}`);
    assert.ok(ideas[0].nama_produk.length > 0);
    assert.ok(ideas[0].catatan_keamanan.length > 0);
  }
});

test("toKilograms converts weight units accurately and refuses to fabricate non-weight units", () => {
  assert.equal(toKilograms(5, "kg"), 5);
  assert.equal(toKilograms(500, "gram"), 0.5);
  assert.equal(toKilograms(1, "ton"), 1000);
  assert.equal(toKilograms(10, "pcs"), null);
  assert.equal(toKilograms(4, "ikat"), null);
});

test("PBKDF2-SHA256 password hashing verifies matching password and rejects wrong password", async () => {
  const hash = await hashPassword("SaberDemo123!");
  assert.ok(hash.startsWith("pbkdf2_sha256$100000$"));
  assert.equal(await verifyPassword("SaberDemo123!", hash), true);
  assert.equal(await verifyPassword("WrongPassword!", hash), false);
});

test("Email verification OTP code is 6 numeric digits and SHA-256 hash matches constant-time", async () => {
  for (let i = 0; i < 20; i++) {
    const code = generateOtpCode();
    assert.match(code, /^\d{6}$/);
  }
  const h1 = await sha256Hex("482913");
  const h2 = await sha256Hex("482913");
  const h3 = await sha256Hex("482914");
  assert.equal(constantTimeEqualHex(h1, h2), true);
  assert.equal(constantTimeEqualHex(h1, h3), false);
});
