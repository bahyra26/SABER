import assert from "node:assert/strict";
import { test } from "node:test";
import type { FunctionArgs } from "convex/server";
import type { ActionCtx, MutationCtx, QueryCtx } from "../convex/_generated/server";
import type { api } from "../convex/_generated/api";
import {
  CATEGORY_RULES,
  HOUR_MS,
  buildRuleBasedUpcyclingIdeas,
  canTransitionListing,
  canTransitionOrder,
  computeDeliveryOptions,
  estimateCo2SavedKg,
  evaluateListingSafety,
  isListingPubliclyActive,
  isSameCity,
  isSameProvince,
  mapLegacyCategoryToSaber,
  resolveCategoryTtlHours,
  sanitizeClassifierOutput,
  sanitizeDeliveryMethods,
  shouldRevealSellerContact,
  toKilograms,
} from "../convex/lib/rules";
import {
  haversineDistanceKm,
  resolveCityCoordinates,
  validateOptionalCoordinates,
} from "../convex/lib/geo";
import {
  constantTimeEqualHex,
  escapeHtml,
  generateOtpCode,
  hashPassword,
  safeDeleteStoredPhoto,
  sanitizeAvatarUrl,
  sha256Hex,
  validatePassword,
  validateSafePhotoUrl,
  validateStoredPhotoIds,
  verifyPassword,
} from "../convex/lib/security";
import { analyzeMaterial, generateUpcycling, type AnalyzeMaterialOutput, type GenerateUpcyclingOutput } from "../convex/ai";
import { saveDraft, createAndSubmit, updateMine, listPublicForSitemap } from "../convex/listings";
import { getPlatformImpact } from "../convex/impact";
import { checkEnvReadiness } from "../convex/health";
import { resolveUserAndRateLimit, saveAiResultOnListing } from "../convex/aiInternal";
import {
  approveMaterial,
  approveSellerApplication,
  rejectSellerApplication,
  saveReviewNotes,
  updateUserStatus,
} from "../convex/admin";
import { activateSeller, login, loginDemo, requestPasswordReset, verifyEmailByCode } from "../convex/auth";
import { generateUploadUrl, confirmUpload } from "../convex/files";
import { getCorsHeaders, handleError, readJsonBody } from "../convex/http";
import { expireOverdueListings, refreshOrganicListingsTtl } from "../convex/maintenance";
import { cancelOrder, simulatePay } from "../convex/orders";
import { updateSellerProfile } from "../convex/profiles";
import { createReview, listByListing } from "../convex/reviews";
import { toggle as toggleFavorite } from "../convex/favorites";
import { addItem as addCartItem, updateQuantity as updateCartQuantity } from "../convex/cart";
import { markAllRead as markAllNotifsRead, markRead as markNotifRead } from "../convex/notifications";
import { purgeDemoData, resetDemoData } from "../convex/seed";
import { detectImageMagicMime } from "../src/lib/server/ai-route-guard";
import {
  buildAuthoritativeConvexMaterial,
  isTrustedListingPhotoUrl,
  validateClientChatImages,
} from "../src/lib/server/upcycling-chat-server";
import { buildUpcyclingSystemPrompt } from "../src/lib/ai/upcycling-chat";
import { parseUpcyclingAnalyzePayload } from "../src/lib/ai/upcycling-analyze";
import { extractConvexErrorMessage } from "../src/types/domain";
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
          return { userId: "seller-1", role: "seller", remaining: 14 };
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
        { sessionToken: args.sessionToken, listingId: args.listingId },
        {
          listingId: args.listingId,
          actorUserId: "seller-1",
          actorRole: "seller",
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

test("Security: loginDemo and requestPasswordReset fail closed without explicit demo env flags", async () => {
  const prevDemoAuth = process.env.ALLOW_DEMO_AUTH;
  const prevDemoOtp = process.env.ALLOW_DEMO_OTP_PREVIEW;
  const prevResend = process.env.RESEND_API_KEY;
  delete process.env.ALLOW_DEMO_AUTH;
  delete process.env.ALLOW_DEMO_OTP_PREVIEW;
  delete process.env.RESEND_API_KEY;
  try {
    const loginDemoHandler = (loginDemo as unknown as {
      _handler: (ctx: MutationCtx, args: { demoKey: string }) => Promise<unknown>;
    })._handler;
    await assert.rejects(
      () => loginDemoHandler({} as MutationCtx, { demoKey: "demo-admin" }),
      /dinonaktifkan/i,
    );

    const resetHandler = (requestPasswordReset as unknown as {
      _handler: (ctx: MutationCtx, args: { email: string }) => Promise<unknown>;
    })._handler;
    await assert.rejects(
      () => resetHandler({} as MutationCtx, { email: "admin@saber.id" }),
      /belum dikonfigurasi/i,
    );
  } finally {
    if (prevDemoAuth !== undefined) process.env.ALLOW_DEMO_AUTH = prevDemoAuth;
    if (prevDemoOtp !== undefined) process.env.ALLOW_DEMO_OTP_PREVIEW = prevDemoOtp;
    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
  }
});

test("Security: verifyEmailByCode does not leak PII for verified users on unauthenticated lookup", async () => {
  const verifyHandler = (verifyEmailByCode as unknown as {
    _handler: (ctx: MutationCtx, args: { email?: string; code: string }) => Promise<unknown>;
  })._handler;
  const fakeCtx = {
    db: {
      query: (table: string) => ({
        withIndex: () => ({
          unique: async () =>
            table === "rateLimits"
              ? null
              : {
                  _id: "user-1",
                  name: "Korban",
                  email: "victim@example.com",
                  whatsapp: "08123456789",
                  role: "seller",
                  status: "active",
                  emailVerified: true,
                },
        }),
      }),
      insert: async () => "rl-1",
      patch: async () => undefined,
    },
  } as unknown as MutationCtx;

  await assert.rejects(
    () => verifyHandler(fakeCtx, { email: "victim@example.com", code: "000000" }),
    /tidak valid/i,
  );
});

test("Security: listings.updateMine forces published listing edits back to menunggu_verifikasi and rejects unsafe URLs", async () => {
  const updateHandler = (updateMine as unknown as {
    _handler: (ctx: MutationCtx, args: Record<string, unknown>) => Promise<{ status: string }>;
  })._handler;

  const patches: Record<string, unknown>[] = [];
  const publishedListing = {
    _id: "listing-1",
    sellerId: "seller-1",
    title: "Kayu Bersih",
    description: "Potongan kayu kering bersih",
    category: "kayu",
    jenisBahan: "Kayu jati",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 10,
    stock: 10,
    unit: "kg",
    minOrder: 1,
    pricePerUnit: 10_000,
    pickupAddress: "Jl. Mawar 1",
    photoIds: [],
    photoUrls: ["https://cdn.example.com/wood.jpg"],
    deliveryMethods: ["pickup", "kurir_lokal"],
    localShippingFeeIdr: 12_000,
    declaredFreeOfProhibited: true,
    status: "terbit",
    publishedAt: Date.now() - 10_000,
  };
  const fakeCtx = {
    db: {
      query: () => ({
        withIndex: () => ({
          unique: async () => ({
            userId: "seller-1",
            expiresAt: Date.now() + 60_000,
            sellerVerifiedAt: Date.now() - 1_000,
          }),
        }),
      }),
      get: async (table: string) =>
        table === "users"
          ? { _id: "seller-1", role: "seller", status: "active" }
          : publishedListing,
      patch: async (_table: string, _id: string, data: Record<string, unknown>) => {
        patches.push(data);
      },
    },
  } as unknown as MutationCtx;

  const res = await updateHandler(fakeCtx, {
    sessionToken: "valid-seller-token-123456",
    listingId: "listing-1",
    title: "Kayu Diubah Jadi B3",
    blacklistChecklist: { kemasan_b3: "ada" },
  });
  assert.equal(res.status, "menunggu_verifikasi");
  assert.equal(patches[0]?.status, "menunggu_verifikasi");
  assert.equal(patches[0]?.publishedAt, undefined);

  await assert.rejects(
    () =>
      updateHandler(fakeCtx, {
        sessionToken: "valid-seller-token-123456",
        listingId: "listing-1",
        photoUrls: ["javascript:alert(1)"],
      }),
    /https/i,
  );
});

test("Security: AI mutations block buyer role and cross-owner IDOR, and generateUpcycling blocks private/hazardous listings", async () => {
  const rateHandler = (resolveUserAndRateLimit as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string; listingId?: string }) => Promise<unknown>;
  })._handler;

  const buyerCtx = {
    db: {
      query: () => ({
        withIndex: () => ({
          unique: async () => ({ userId: "buyer-1", expiresAt: Date.now() + 60_000 }),
        }),
      }),
      get: async () => ({ _id: "buyer-1", role: "buyer", status: "active" }),
    },
  } as unknown as MutationCtx;
  await assert.rejects(
    () => rateHandler(buyerCtx, { sessionToken: "valid-buyer-token-123456" }),
    /tidak memiliki izin/i,
  );

  const saveAiHandler = (saveAiResultOnListing as unknown as {
    _handler: (ctx: MutationCtx, args: Record<string, unknown>) => Promise<unknown>;
  })._handler;
  const crossOwnerCtx = {
    db: {
      get: async () => ({ _id: "listing-victim", sellerId: "seller-victim" }),
    },
  } as unknown as MutationCtx;
  await assert.rejects(
    () =>
      saveAiHandler(crossOwnerCtx, {
        listingId: "listing-victim",
        actorUserId: "seller-attacker",
        actorRole: "seller",
        aiStatus: "selesai",
      }),
    /tidak memiliki izin/i,
  );

  const upcyclingHandler = (generateUpcycling as unknown as {
    _handler: (ctx: ActionCtx, args: Record<string, unknown>) => Promise<GenerateUpcyclingOutput>;
  })._handler;

  // Unauthenticated caller rejected on generateUpcycling
  const guestCtx = {
    runQuery: async () => ({
      listing: {
        _id: "pub-1",
        sellerId: "seller-1",
        status: "terbit",
        category: "kayu",
        condition: "kering",
        cleanliness: "bersih",
        declaredFreeOfProhibited: true,
        safetyDecision: "lolos_awal",
      },
      viewerId: null,
      viewerRole: null,
    }),
  } as unknown as ActionCtx;
  await assert.rejects(
    () => upcyclingHandler(guestCtx, { listingId: "pub-1", sessionToken: "invalid-token" }),
    /masuk terlebih dahulu/i,
  );

  // Private draft rejected for authenticated non-owner buyer
  const draftCtx = {
    runQuery: async () => ({
      listing: {
        _id: "draft-1",
        sellerId: "seller-1",
        status: "draf",
        category: "kayu",
        condition: "kering",
        cleanliness: "bersih",
        declaredFreeOfProhibited: true,
        safetyDecision: "lolos_awal",
      },
      viewerId: "buyer-1",
      viewerRole: "buyer",
    }),
  } as unknown as ActionCtx;
  await assert.rejects(
    () => upcyclingHandler(draftCtx, { listingId: "draft-1", sessionToken: "valid-buyer-token" }),
    /tidak ditemukan/i,
  );

  // Blocked published listing returns empty ideas even when stale cache exists
  const blockedCtx = {
    runQuery: async () => ({
      listing: {
        _id: "blocked-1",
        sellerId: "seller-1",
        status: "terbit",
        category: "kayu",
        condition: "tampak_busuk",
        cleanliness: "kotor_berat",
        declaredFreeOfProhibited: true,
        safetyDecision: "diblokir",
        upcycling: {
          provider: "cache",
          disclaimer: "stale",
          ide: [{ nama_produk: "Stale Idea" }],
          generatedAt: 1,
        },
      },
      viewerId: "buyer-1",
      viewerRole: "buyer",
    }),
  } as unknown as ActionCtx;
  const blockedOut = await upcyclingHandler(blockedCtx, {
    listingId: "blocked-1",
    sessionToken: "valid-buyer-token",
  });
  assert.deepEqual(blockedOut.ide, []);
});

test("Security & Data Loss: orders.simulatePay commits expired rollback-free and cancelOrder blocks paid buyer cancel", async () => {
  const prevPay = process.env.ENABLE_DEMO_PAYMENT;
  delete process.env.ENABLE_DEMO_PAYMENT;
  const payHandler = (simulatePay as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string; orderId: string }) => Promise<Record<string, unknown>>;
  })._handler;
  const cancelHandler = (cancelOrder as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string; orderId: string; reason: string }) => Promise<unknown>;
  })._handler;

  try {
    await assert.rejects(
      () => payHandler({} as MutationCtx, { sessionToken: "tok-1234567890123456", orderId: "ord-1" }),
      /dinonaktifkan/i,
    );

    process.env.ENABLE_DEMO_PAYMENT = "true";
    const patches: Array<{ table: string; data: Record<string, unknown> }> = [];
    const expiredOrder = {
      _id: "ord-1",
      buyerId: "buyer-1",
      sellerId: "seller-1",
      listingId: "listing-1",
      qty: 3,
      status: "dibuat",
      paymentExpiresAt: Date.now() - 5_000,
    };
    const listing = {
      _id: "listing-1",
      quantity: 10,
      stock: 0,
      unit: "kg",
      status: "habis",
      expiresAt: Date.now() + 60_000,
    };
    const expiredCtx = {
      db: {
        query: () => ({
          withIndex: () => ({
            unique: async () => ({ userId: "buyer-1", expiresAt: Date.now() + 60_000 }),
          }),
        }),
        get: async (table: string) =>
          table === "users"
            ? { _id: "buyer-1", role: "buyer", status: "active" }
            : table === "orders"
              ? expiredOrder
              : listing,
        patch: async (table: string, _id: string, data: Record<string, unknown>) => {
          patches.push({ table, data });
        },
      },
    } as unknown as MutationCtx;

    // Must return typed failure without throwing so both order expiry and stock restoration commit!
    const payRes = await payHandler(expiredCtx, {
      sessionToken: "tok-1234567890123456",
      orderId: "ord-1",
    });
    assert.equal(payRes.ok, false);
    assert.equal(payRes.expired, true);
    assert.equal(patches.length, 2);
    assert.equal(patches[0].data.status, "kedaluwarsa_bayar");
    assert.equal(patches[1].data.stock, 3);
    assert.equal(patches[1].data.status, "terbit");

    // Paid order cannot be self-cancelled by buyer (prevents scraping seller WhatsApp/pickup for free)
    const paidCtx = {
      db: {
        query: () => ({
          withIndex: () => ({
            unique: async () => ({ userId: "buyer-1", expiresAt: Date.now() + 60_000 }),
          }),
        }),
        get: async (table: string) =>
          table === "users"
            ? { _id: "buyer-1", role: "buyer", status: "active" }
            : { ...expiredOrder, status: "dibayar" },
      },
    } as unknown as MutationCtx;
    await assert.rejects(
      () =>
        cancelHandler(paidCtx, {
          sessionToken: "tok-1234567890123456",
          orderId: "ord-1",
          reason: "Sudah dapat WA penjual",
        }),
      /sudah dibayar tidak dapat dibatalkan sepihak/i,
    );
  } finally {
    if (prevPay === undefined) delete process.env.ENABLE_DEMO_PAYMENT;
    else process.env.ENABLE_DEMO_PAYMENT = prevPay;
  }
});

test("Security: favorites blocks non-public listings, resetDemoData preserves real adminLogs, and sanitizers block XSS/unsafe URLs", async () => {
  const favHandler = (toggleFavorite as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string; listingId: string }) => Promise<unknown>;
  })._handler;
  const favCtx = {
    db: {
      query: (table: string) => ({
        withIndex: () => ({
          unique: async () =>
            table === "sessions" ? { userId: "buyer-1", expiresAt: Date.now() + 60_000 } : null,
        }),
      }),
      get: async (table: string) =>
        table === "users"
          ? { _id: "buyer-1", role: "buyer", status: "active" }
          : { _id: "draft-1", status: "draf" },
    },
  } as unknown as MutationCtx;
  await assert.rejects(
    () => favHandler(favCtx, { sessionToken: "tok-1234567890123456", listingId: "draft-1" }),
    /tidak ditemukan atau belum tersedia/i,
  );

  // resetDemoData only deletes isSimulation adminLogs
  const deletedLogs: string[] = [];
  const resetHandler = (resetDemoData as unknown as {
    _handler: (ctx: MutationCtx, args: { confirmReset: boolean }) => Promise<unknown>;
  })._handler;
  const seedCtx = {
    db: {
      query: (table: string) => ({
        collect: async () =>
          table === "adminLogs"
            ? [
                { _id: "log-sim", isSimulation: true },
                { _id: "log-real", isSimulation: false },
                { _id: "log-legacy-real" },
              ]
            : [],
        withIndex: () => ({ unique: async () => ({ _id: "existing-id" }) }),
      }),
      delete: async (table: string, id: string) => {
        if (table === "adminLogs") deletedLogs.push(id);
      },
      get: async () => null,
      insert: async () => "inserted-id",
    },
  } as unknown as MutationCtx;
  await resetHandler(seedCtx, { confirmReset: true });
  assert.deepEqual(deletedLogs, ["log-sim"]);

  assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  assert.throws(() => validateSafePhotoUrl("javascript:alert(1)"), /https/i);
  assert.throws(() => sanitizeAvatarUrl("data:text/html;base64,PHNjcmlwdD4="), /tidak didukung/i);
  assert.equal(sanitizeAvatarUrl(""), undefined);
  assert.equal(sanitizeAvatarUrl("https://cdn.example.com/a.png"), "https://cdn.example.com/a.png");

  // Image magic byte detection rejects spoofed text payload
  assert.equal(detectImageMagicMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), "image/jpeg");
  assert.equal(detectImageMagicMime(new TextEncoder().encode("<html>not an image</html>")), null);
});

test("Security Audit #1 & #3: login blocks demo accounts when ALLOW_DEMO_AUTH is off, hides suspended status on wrong password, enforces rate limits & 8-char password", async () => {
  const prevDemoAuth = process.env.ALLOW_DEMO_AUTH;
  delete process.env.ALLOW_DEMO_AUTH;

  assert.throws(() => validatePassword("1234567"), /8 hingga 128 karakter/i);
  assert.doesNotThrow(() => validatePassword("12345678"));

  const passwordHash = await hashPassword("SaberDemo123!");
  const loginHandler = (login as unknown as {
    _handler: (ctx: MutationCtx, args: { email: string; password: string }) => Promise<unknown>;
  })._handler;

  const rateStore = new Map<string, { _id: string; key: string; windowStart: number; count: number }>();

  function makeLoginCtx(userRecord: Record<string, unknown>) {
    return {
      db: {
        query: (table: string) => ({
          withIndex: (_idx: string, fn?: (q: { eq: (k: string, v: string) => unknown }) => unknown) => {
            let queriedKey = "";
            if (fn) {
              fn({
                eq: (_k: string, v: string) => {
                  queriedKey = v;
                  return null;
                },
              });
            }
            return {
              unique: async () =>
                table === "rateLimits" ? (rateStore.get(queriedKey) ?? null) : userRecord,
            };
          },
        }),
        insert: async (table: string, doc: Record<string, unknown>) => {
          if (table === "rateLimits") {
            const id = `rl-${rateStore.size + 1}`;
            rateStore.set(String(doc.key), {
              _id: id,
              key: String(doc.key),
              windowStart: Number(doc.windowStart),
              count: Number(doc.count),
            });
            return id;
          }
          return "inserted";
        },
        patch: async (table: string, _id: string, data: Record<string, unknown>) => {
          if (table === "rateLimits") {
            for (const entry of rateStore.values()) {
              if (entry._id === _id) {
                Object.assign(entry, data);
              }
            }
          }
        },
      },
    } as unknown as MutationCtx;
  }

  try {
    // 1. Seeded demo admin must be rejected with generic invalid-credentials error when ALLOW_DEMO_AUTH is off
    const demoAdminCtx = makeLoginCtx({
      _id: "admin-demo",
      email: "admin@saber.id",
      role: "admin",
      status: "active",
      isDemoAccount: true,
      passwordHash,
    });
    await assert.rejects(
      () => loginHandler(demoAdminCtx, { email: "admin@saber.id", password: "SaberDemo123!" }),
      /email atau kata sandi salah/i,
    );

    // 2. Suspended user with wrong password must get generic error, NOT "Akun Anda sedang ditangguhkan"
    const suspendedCtx = makeLoginCtx({
      _id: "user-susp",
      email: "susp@saber.web.id",
      role: "buyer",
      status: "suspended",
      isDemoAccount: false,
      passwordHash,
    });
    await assert.rejects(
      () => loginHandler(suspendedCtx, { email: "susp@saber.web.id", password: "WrongPassword!" }),
      /email atau kata sandi salah/i,
    );

    // 3. After 10 attempts for the same email, rate limiter blocks with "Terlalu banyak percobaan"
    for (let i = 0; i < 10; i++) {
      await assert.rejects(
        () => loginHandler(suspendedCtx, { email: "bruteforce@saber.web.id", password: "WrongPassword!" }),
        /email atau kata sandi salah/i,
      );
    }
    await assert.rejects(
      () => loginHandler(suspendedCtx, { email: "bruteforce@saber.web.id", password: "WrongPassword!" }),
      /terlalu banyak percobaan/i,
    );
  } finally {
    if (prevDemoAuth !== undefined) process.env.ALLOW_DEMO_AUTH = prevDemoAuth;
  }
});

test("Security Audit #3: unverified accounts are blocked from file uploads and AI screening", async () => {
  const uploadHandler = (generateUploadUrl as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string }) => Promise<unknown>;
  })._handler;
  const aiRateHandler = (resolveUserAndRateLimit as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string }) => Promise<unknown>;
  })._handler;

  const unverifiedSellerCtx = {
    db: {
      query: () => ({
        withIndex: () => ({
          unique: async () => ({
            userId: "seller-unverified",
            expiresAt: Date.now() + 60_000,
            sellerVerifiedAt: Date.now() - 1_000,
          }),
        }),
      }),
      get: async () => ({
        _id: "seller-unverified",
        role: "seller",
        status: "active",
        emailVerified: false,
      }),
    },
    storage: {
      generateUploadUrl: async () => "https://storage.convex.cloud/upload",
    },
  } as unknown as MutationCtx;

  await assert.rejects(
    () => uploadHandler(unverifiedSellerCtx, { sessionToken: "tok-unverified-123456" }),
    /email anda belum terverifikasi/i,
  );
  await assert.rejects(
    () => aiRateHandler(unverifiedSellerCtx, { sessionToken: "tok-unverified-123456" }),
    /email anda belum terverifikasi/i,
  );
});

test("Security Audit #4: expireOverdueListings uses by_status_expiresAt and still expires terbit rows past 105 already-expired/draft rows", async () => {
  const expireHandler = (expireOverdueListings as unknown as {
    _handler: (ctx: MutationCtx, args: Record<string, never>) => Promise<{ expiredCount: number }>;
  })._handler;

  const now = Date.now();
  const rows: Array<{ _id: string; status: string; expiresAt?: number }> = [];
  for (let i = 0; i < 60; i++) {
    rows.push({ _id: `draft-${i}`, status: "draf", expiresAt: undefined });
  }
  for (let i = 0; i < 60; i++) {
    rows.push({ _id: `old-exp-${i}`, status: "kedaluwarsa", expiresAt: now - 100_000 - i });
  }
  rows.push({ _id: "overdue-terbit-1", status: "terbit", expiresAt: now - 5_000 });
  rows.push({ _id: "future-terbit-1", status: "terbit", expiresAt: now + 60_000 });

  let usedIndex = "";
  const patched: Array<{ id: string; status: string }> = [];

  const fakeCtx = {
    db: {
      query: (table: string) => {
        assert.equal(table, "listings");
        return {
          withIndex: (indexName: string, fn: (q: {
            eq: (f: string, v: unknown) => { gt: (f2: string, v2: number) => { lte: (f3: string, v3: number) => unknown } };
          }) => unknown) => {
            usedIndex = indexName;
            let statusFilter = "";
            let minExp = -Infinity;
            let maxExp = Infinity;
            fn({
              eq: (_f, v) => {
                statusFilter = String(v);
                return {
                  gt: (_f2, v2) => {
                    minExp = v2;
                    return {
                      lte: (_f3, v3) => {
                        maxExp = v3;
                        return null;
                      },
                    };
                  },
                };
              },
            });
            return {
              take: async (limit: number) =>
                rows
                  .filter(
                    (r) =>
                      r.status === statusFilter &&
                      typeof r.expiresAt === "number" &&
                      r.expiresAt > minExp &&
                      r.expiresAt <= maxExp,
                  )
                  .slice(0, limit),
            };
          },
        };
      },
      patch: async (_table: string, id: string, data: Record<string, unknown>) => {
        patched.push({ id, status: String(data.status) });
      },
    },
    scheduler: {
      runAfter: async () => undefined,
    },
  } as unknown as MutationCtx;

  const result = await expireHandler(fakeCtx, {});
  assert.equal(usedIndex, "by_status_expiresAt");
  assert.equal(result.expiredCount, 1);
  assert.deepEqual(patched, [{ id: "overdue-terbit-1", status: "kedaluwarsa" }]);
});

test("Security Audit #5 & Minor: saveReviewNotes auto-withdraws live listing marked diblokir, isListingPubliclyActive rejects diblokir, and updateUserStatus revokes sessions on suspend", async () => {
  assert.equal(
    isListingPubliclyActive({
      status: "terbit",
      stock: 5,
      expiresAt: Date.now() + 60_000,
      safetyDecision: "diblokir",
    }),
    false,
  );

  const saveNotesHandler = (saveReviewNotes as unknown as {
    _handler: (ctx: MutationCtx, args: Record<string, unknown>) => Promise<{ autoWithdrawn: boolean; safety: { decision: string } }>;
  })._handler;

  const patches: Array<{ table: string; data: Record<string, unknown> }> = [];
  const adminLogs: Record<string, unknown>[] = [];
  const reviewCtx = {
    db: {
      query: () => ({
        withIndex: () => ({
          unique: async () => ({ userId: "admin-1", expiresAt: Date.now() + 60_000 }),
        }),
      }),
      get: async (table: string) =>
        table === "users"
          ? { _id: "admin-1", role: "admin", status: "active" }
          : {
              _id: "listing-live",
              status: "terbit",
              category: "kayu",
              condition: "kering",
              cleanliness: "bersih",
              declaredFreeOfProhibited: true,
            },
      patch: async (table: string, _id: string, data: Record<string, unknown>) => {
        patches.push({ table, data });
      },
      insert: async (_table: string, doc: Record<string, unknown>) => {
        adminLogs.push(doc);
        return "log-1";
      },
    },
  } as unknown as MutationCtx;

  const noteRes = await saveNotesHandler(reviewCtx, {
    sessionToken: "valid-admin-token-123456",
    listingId: "listing-live",
    blacklistChecklist: { limbah_medis: "ada" },
    reviewNotes: "Ditemukan residu medis saat inspeksi ulang.",
  });
  assert.equal(noteRes.safety.decision, "diblokir");
  assert.equal(noteRes.autoWithdrawn, true);
  assert.equal(patches[0]?.data.status, "ditarik");
  assert.equal(adminLogs.length, 1);

  // Suspending user revokes active sessions
  const updateStatusHandler = (updateUserStatus as unknown as {
    _handler: (ctx: MutationCtx, args: Record<string, unknown>) => Promise<unknown>;
  })._handler;
  const revokedSessions: string[] = [];
  const suspendCtx = {
    db: {
      query: (table: string) => ({
        withIndex: () => ({
          unique: async () =>
            table === "sessions" ? { userId: "admin-1", expiresAt: Date.now() + 60_000 } : null,
          take: async () =>
            table === "sessions" ? [{ _id: "sess-target-1" }, { _id: "sess-target-2" }] : [],
          order: () => ({
            take: async () =>
              table === "sessions" ? [{ _id: "sess-target-1" }, { _id: "sess-target-2" }] : [],
          }),
        }),
      }),
      get: async (_table: string, id: string) =>
        id === "admin-1"
          ? { _id: "admin-1", role: "admin", status: "active" }
          : { _id: "user-target", role: "seller", status: "active" },
      patch: async (table: string, id: string, data: Record<string, unknown>) => {
        if (table === "sessions" && typeof data.revokedAt === "number") {
          revokedSessions.push(id);
        }
      },
      delete: async () => undefined,
      insert: async () => "log-susp",
    },
  } as unknown as MutationCtx;

  await updateStatusHandler(suspendCtx, {
    sessionToken: "valid-admin-token-123456",
    userId: "user-target",
    status: "suspended",
    reason: "Pelanggaran berulang material B3.",
  });
  assert.deepEqual(revokedSessions, ["sess-target-1", "sess-target-2"]);
});

test("Security Audit #6: upcycling-chat strips client-injected fields, blocks diblokir listings, and rejects spoofed base64 images", () => {
  const authoritative = buildAuthoritativeConvexMaterial({
    _id: "listing-safe-1",
    title: "Kain Perca Katun",
    category: "kain",
    categoryLabel: "Kain",
    description: "Potongan kain katun bersih",
    condition: "kering",
    characteristic: "kering_tahan_lama",
    stock: 15,
    unit: "kg",
    pricePerUnit: 8_000,
    minOrder: 2,
    city: "Bandung",
    deliveryMethods: ["pickup", "ekspedisi_antarkota"],
    seller: { businessName: "Konveksi Aman" },
    purchasable: true,
    status: "terbit",
    declaredFreeOfProhibited: true,
    safetyDecision: "lolos_awal",
  });
  assert.equal("sellerDescription" in authoritative, false);
  assert.equal("intendedUse" in authoritative, false);
  assert.equal(authoritative.safetyStatus, "no_known_policy_trigger");
  const prompt = buildUpcyclingSystemPrompt(authoritative);
  assert.ok(prompt.includes("Kain Perca Katun"));

  const blocked = buildAuthoritativeConvexMaterial({
    _id: "listing-b3-1",
    title: "Jerigen Bekas Kimia",
    category: "plastik",
    categoryLabel: "Plastik",
    description: "Jerigen bekas pelarut",
    condition: "kering",
    characteristic: "kering_tahan_lama",
    stock: 10,
    unit: "pcs",
    pricePerUnit: 5_000,
    minOrder: 1,
    city: "Surabaya",
    purchasable: true,
    status: "terbit",
    declaredFreeOfProhibited: true,
    safetyDecision: "diblokir",
    upcycling: {
      ide: [{ nama_produk: "Pot", tingkat_kesulitan: "mudah", alat_atau_proses: ["gunting"] }],
    },
  });
  assert.equal(blocked.recommendationMode, "blocked");
  assert.equal(blocked.safetyStatus, "blocked");
  assert.equal(blocked.canPurchase, false);
  assert.deepEqual(blocked.baselineIdeas, []);

  // Magic-byte validation drops spoofed text disguised as image/jpeg
  const validPngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const validated = validateClientChatImages([
    { mimeType: "image/jpeg", data: Buffer.from("<html>xss</html>").toString("base64") },
    { mimeType: "image/jpeg", data: validPngBytes.toString("base64") },
  ]);
  assert.equal(validated.length, 1);
  assert.equal(validated[0].mimeType, "image/png");

  assert.equal(isTrustedListingPhotoUrl("https://abc.convex.cloud/api/storage/123"), true);
  assert.equal(isTrustedListingPhotoUrl("https://evil.tracker.example/pixel.png"), false);
});

test("Security Audit #8, #9, #10, #12, #18: province unknown handling, seller cancel re-verification, photo ownership, createAndSubmit idempotency, and photo URL allowlist", async () => {
  // #8: Unknown province ("Indonesia") never falsely matches same province
  assert.equal(isSameProvince("Indonesia", "Indonesia"), false);
  assert.equal(isSameProvince("", ""), false);
  assert.equal(isSameProvince("Jawa Timur", "jawa timur"), true);

  // #18: Untrusted external photo host blocked by default
  const prevAllowExt = process.env.ALLOW_EXTERNAL_PHOTO_URLS;
  delete process.env.ALLOW_EXTERNAL_PHOTO_URLS;
  try {
    assert.throws(() => validateSafePhotoUrl("https://tracker.evil.example/a.jpg"), /tidak diizinkan/i);
    assert.equal(
      validateSafePhotoUrl("https://happy-cat-123.convex.cloud/api/storage/abc"),
      "https://happy-cat-123.convex.cloud/api/storage/abc",
    );
    assert.equal(
      validateSafePhotoUrl("https://saber.web.id/images/sample.jpg"),
      "https://saber.web.id/images/sample.jpg",
    );
  } finally {
    if (prevAllowExt !== undefined) process.env.ALLOW_EXTERNAL_PHOTO_URLS = prevAllowExt;
  }

  // #9: Seller cancelling order without sellerVerifiedAt is rejected
  const cancelHandler = (cancelOrder as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string; orderId: string; reason: string }) => Promise<unknown>;
  })._handler;
  const unverifiedSellerOrderCtx = {
    db: {
      query: () => ({
        withIndex: () => ({
          unique: async () => ({
            userId: "seller-1",
            expiresAt: Date.now() + 60_000,
            sellerVerifiedAt: undefined,
          }),
        }),
      }),
      get: async (table: string) =>
        table === "users"
          ? { _id: "seller-1", role: "seller", status: "active" }
          : { _id: "ord-paid", buyerId: "buyer-1", sellerId: "seller-1", status: "dibayar" },
    },
  } as unknown as MutationCtx;
  await assert.rejects(
    () =>
      cancelHandler(unverifiedSellerOrderCtx, {
        sessionToken: "tok-seller-unverified-123",
        orderId: "ord-paid",
        reason: "Batal sepihak",
      }),
    /verifikasi ulang kata sandi penjual/i,
  );

  // #10: validateStoredPhotoIds blocks cross-owner reuse; safeDeleteStoredPhoto preserves other-owner file
  const deletedStorageIds: string[] = [];
  const storageCtx = {
    db: {
      system: {
        get: async () => ({ contentType: "image/jpeg", size: 2048 }),
      },
      query: (table: string) => ({
        withIndex: () => ({
          unique: async () =>
            table === "uploadedFiles"
              ? { _id: "uf-1", storageId: "storage-victim", ownerId: "seller-victim" }
              : null,
        }),
        take: async () => [],
      }),
    },
    storage: {
      delete: async (id: string) => {
        deletedStorageIds.push(id);
      },
    },
  } as unknown as MutationCtx;

  await assert.rejects(
    () =>
      validateStoredPhotoIds(
        storageCtx,
        ["storage-victim" as never],
        "seller-attacker" as never,
        "seller",
      ),
    /milik pengguna lain/i,
  );
  const deleted = await safeDeleteStoredPhoto(
    storageCtx,
    "storage-victim" as never,
    "seller-attacker" as never,
    "seller",
  );
  assert.equal(deleted, false);
  assert.deepEqual(deletedStorageIds, []);

  // #12: listings.createAndSubmit returns existing listing when requestId already exists
  const createSubmitHandler = (createAndSubmit as unknown as {
    _handler: (ctx: MutationCtx, args: Record<string, unknown>) => Promise<{ listingId: string; status: string }>;
  })._handler;
  let insertCalled = false;
  const idemCtx = {
    db: {
      query: (table: string) => ({
        withIndex: () => ({
          unique: async () => {
            if (table === "sessions") {
              return {
                userId: "seller-1",
                expiresAt: Date.now() + 60_000,
                sellerVerifiedAt: Date.now() - 1_000,
              };
            }
            if (table === "listings") {
              return {
                _id: "listing-existing-idem",
                status: "menunggu_verifikasi",
                safetyDecision: "lolos_awal",
                flags: [],
              };
            }
            return null;
          },
        }),
      }),
      get: async () => ({ _id: "seller-1", role: "seller", status: "active", emailVerified: true }),
      insert: async () => {
        insertCalled = true;
        return "should-not-insert";
      },
    },
  } as unknown as MutationCtx;
  const idemRes = await createSubmitHandler(idemCtx, {
    sessionToken: "tok-seller-1234567890",
    requestId: "req-uuid-123",
    title: "Kardus Bekas",
    description: "Kardus kering",
    category: "kardus",
    jenisBahan: "Kardus bergelombang",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 20,
    unit: "kg",
    minOrder: 5,
    pricePerUnit: 3_000,
    province: "Jawa Barat",
    city: "Bandung",
    pickupAddress: "Jl. Asia Afrika 10",
    declaredFreeOfProhibited: true,
  });
  assert.equal(idemRes.listingId, "listing-existing-idem");
  assert.equal(insertCalled, false);
});

test("Security Audit #11: convex/http.ts omits wildcard CORS when APP_BASE_URL is unset, rejects non-object JSON with 400, and hides raw 500 strings", async () => {
  const prevBaseUrl = process.env.APP_BASE_URL;
  delete process.env.APP_BASE_URL;
  try {
    const cors = getCorsHeaders();
    assert.equal("Access-Control-Allow-Origin" in cors, false);

    process.env.APP_BASE_URL = "https://saber.web.id/";
    const corsWithOrigin = getCorsHeaders();
    assert.equal(corsWithOrigin["Access-Control-Allow-Origin"], "https://saber.web.id");

    const arrayReq = new Request("https://saber.web.id/api/auth/login", {
      method: "POST",
      body: JSON.stringify([1, 2, 3]),
    });
    await assert.rejects(() => readJsonBody(arrayReq), /harus berupa objek/i);

    const nullReq = new Request("https://saber.web.id/api/auth/login", {
      method: "POST",
      body: "null",
    });
    await assert.rejects(() => readJsonBody(nullReq), /harus berupa objek/i);

    const valErr = new Error("ArgumentValidationError: Object contains extra field");
    const valRes = handleError(valErr);
    assert.equal(valRes.status, 400);

    const internalErr = new Error("SECRET_INTERNAL_STACK_DETAIL_123");
    const internalRes = handleError(internalErr);
    assert.equal(internalRes.status, 500);
    const bodyText = await internalRes.text();
    assert.equal(bodyText.includes("SECRET_INTERNAL_STACK_DETAIL_123"), false);
  } finally {
    if (prevBaseUrl === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = prevBaseUrl;
  }
});

test("Server-synced cart enforces ownership, self-purchase block, safety block, and stock limits", async () => {
  const addHandler = (addCartItem as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string; listingId: string; quantity: number }) => Promise<unknown>;
  })._handler;
  const updateQtyHandler = (updateCartQuantity as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string; cartItemId: string; quantity: number }) => Promise<unknown>;
  })._handler;

  const inserted: Record<string, unknown>[] = [];
  const makeCartCtx = (listing: Record<string, unknown>, cartRow?: Record<string, unknown>) =>
    ({
      db: {
        query: (table: string) => ({
          withIndex: () => ({
            unique: async () =>
              table === "sessions" ? { userId: "buyer-1", expiresAt: Date.now() + 60_000 } : null,
            take: async () => [],
          }),
        }),
        get: async (table: string) =>
          table === "users"
            ? { _id: "buyer-1", role: "buyer", status: "active" }
            : table === "cartItems"
              ? (cartRow ?? null)
              : listing,
        insert: async (_table: string, doc: Record<string, unknown>) => {
          inserted.push(doc);
          return "cart-item-1";
        },
        patch: async () => undefined,
        delete: async () => undefined,
      },
    }) as unknown as MutationCtx;

  // Cannot buy own listing
  await assert.rejects(
    () =>
      addHandler(
        makeCartCtx({
          _id: "l-own",
          sellerId: "buyer-1",
          status: "terbit",
          stock: 10,
          minOrder: 1,
          unit: "kg",
        }),
        { sessionToken: "tok-buyer-1234567890", listingId: "l-own", quantity: 2 },
      ),
    /milik sendiri/i,
  );

  // Cannot add diblokir listing
  await assert.rejects(
    () =>
      addHandler(
        makeCartCtx({
          _id: "l-b3",
          sellerId: "seller-1",
          status: "terbit",
          safetyDecision: "diblokir",
          stock: 10,
          minOrder: 1,
          unit: "kg",
        }),
        { sessionToken: "tok-buyer-1234567890", listingId: "l-b3", quantity: 2 },
      ),
    /habis atau masa tayangnya berakhir/i,
  );

  // Valid item inserts cleanly
  await addHandler(
    makeCartCtx({
      _id: "l-ok",
      sellerId: "seller-1",
      status: "terbit",
      safetyDecision: "lolos_awal",
      stock: 10,
      minOrder: 2,
      unit: "kg",
      expiresAt: Date.now() + 60_000,
    }),
    { sessionToken: "tok-buyer-1234567890", listingId: "l-ok", quantity: 3 },
  );
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].quantity, 3);

  // Cross-user IDOR on cartItems.updateQuantity is blocked
  await assert.rejects(
    () =>
      updateQtyHandler(
        makeCartCtx({}, { _id: "cart-victim", userId: "buyer-other", listingId: "l-ok", quantity: 1 }),
        { sessionToken: "tok-buyer-1234567890", cartItemId: "cart-victim", quantity: 5 },
      ),
    /tidak ditemukan/i,
  );
});

test("Server-synced notificationReads deduplicates keys and purgeDemoData preserves real production records", async () => {
  const markReadHandler = (markNotifRead as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string; notifKey: string }) => Promise<unknown>;
  })._handler;
  const markAllHandler = (markAllNotifsRead as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string; notifKeys: string[] }) => Promise<unknown>;
  })._handler;

  const savedKeys = new Set<string>();
  const notifCtx = {
    db: {
      query: (table: string) => ({
        withIndex: (_idx: string, fn?: (q: { eq: (f: string, v: string) => { eq?: (f2: string, v2: string) => unknown } }) => unknown) => {
          let queriedKey = "";
          if (fn) {
            fn({
              eq: (_f, v) => {
                queriedKey = v;
                return {
                  eq: (_f2, v2) => {
                    queriedKey = v2;
                    return null;
                  },
                };
              },
            });
          }
          return {
            unique: async () =>
              table === "sessions"
                ? { userId: "buyer-1", expiresAt: Date.now() + 60_000 }
                : savedKeys.has(queriedKey)
                  ? { _id: "nr-1", notifKey: queriedKey }
                  : null,
          };
        },
      }),
      get: async () => ({ _id: "buyer-1", role: "buyer", status: "active" }),
      insert: async (_table: string, doc: Record<string, unknown>) => {
        savedKeys.add(String(doc.notifKey));
        return "nr-new";
      },
    },
  } as unknown as MutationCtx;

  await markReadHandler(notifCtx, { sessionToken: "tok-buyer-1234567890", notifKey: "notif-a" });
  await markAllHandler(notifCtx, {
    sessionToken: "tok-buyer-1234567890",
    notifKeys: ["notif-a", "notif-b", "notif-b"],
  });
  assert.deepEqual([...savedKeys].sort(), ["notif-a", "notif-b"]);

  // purgeDemoData deletes only demo accounts & simulation rows, never real production rows
  const purgeHandler = (purgeDemoData as unknown as {
    _handler: (ctx: MutationCtx, args: { confirmPurge: boolean }) => Promise<{ deletedUsers: number; deletedListings: number; deletedOrders: number }>;
  })._handler;
  const deletedIds: string[] = [];
  const purgeCtx = {
    db: {
      query: (table: string) => ({
        collect: async () => {
          if (table === "users") {
            return [
              { _id: "u-demo", isDemoAccount: true },
              { _id: "u-real", isDemoAccount: false },
            ];
          }
          if (table === "listings") {
            return [
              { _id: "l-sim", isSimulation: true },
              { _id: "l-real", isSimulation: false },
            ];
          }
          if (table === "orders") {
            return [
              { _id: "o-sim", isSimulation: true },
              { _id: "o-real" },
            ];
          }
          return [];
        },
        withIndex: () => ({
          collect: async () => [],
          unique: async () => null,
        }),
      }),
      delete: async (_table: string, id: string) => {
        deletedIds.push(id);
      },
    },
  } as unknown as MutationCtx;

  const purgeRes = await purgeHandler(purgeCtx, { confirmPurge: true });
  assert.equal(purgeRes.deletedUsers, 1);
  assert.equal(purgeRes.deletedListings, 1);
  assert.equal(purgeRes.deletedOrders, 1);
  assert.deepEqual(deletedIds.sort(), ["l-sim", "o-sim", "u-demo"]);
});

test("Seller onboarding requires admin approval: activateSeller stays buyer/menunggu_verifikasi until admin approves or rejects", async () => {
  const activateHandler = (activateSeller as unknown as {
    _handler: (ctx: MutationCtx, args: Record<string, unknown>) => Promise<{ pendingAdminApproval: boolean; user: { role: string }; sellerProfile: { verificationStatus?: string } }>;
  })._handler;
  const approveSellerHandler = (approveSellerApplication as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string; userId: string; reason?: string }) => Promise<{ role: string; verificationStatus: string }>;
  })._handler;
  const rejectSellerHandler = (rejectSellerApplication as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string; userId: string; reason: string }) => Promise<{ role: string; verificationStatus: string }>;
  })._handler;

  const passwordHash = await hashPassword("RahasiaSeller123!");
  let storedUser: Record<string, unknown> = {
    _id: "buyer-applicant",
    name: "Budi UMKM",
    email: "budi@umkm.id",
    passwordHash,
    role: "buyer",
    status: "active",
    province: "Jawa Timur",
    city: "Surabaya",
    whatsapp: "081234567890",
    emailVerified: true,
    onboarded: true,
    createdAt: Date.now(),
  };
  let storedProfile: Record<string, unknown> | null = null;
  const auditLogs: Record<string, unknown>[] = [];

  const sellerFlowCtx = {
    db: {
      query: (table: string) => ({
        withIndex: () => ({
          unique: async () => {
            if (table === "sessions") {
              return { _id: "sess-1", userId: "buyer-applicant", expiresAt: Date.now() + 60_000 };
            }
            if (table === "sellerProfiles") return storedProfile;
            return null;
          },
        }),
      }),
      get: async (table: string, id: string) => {
        if (table === "users") {
          return id === "admin-1"
            ? { _id: "admin-1", role: "admin", status: "active", name: "Admin" }
            : storedUser;
        }
        return null;
      },
      insert: async (table: string, doc: Record<string, unknown>) => {
        if (table === "sellerProfiles") {
          storedProfile = { _id: "sp-1", ...doc };
          return "sp-1";
        }
        if (table === "adminLogs") {
          auditLogs.push(doc);
          return "log-1";
        }
        return "rl-1";
      },
      patch: async (table: string, _id: string, data: Record<string, unknown>) => {
        if (table === "users") storedUser = { ...storedUser, ...data };
        if (table === "sellerProfiles" && storedProfile) {
          storedProfile = { ...storedProfile, ...data };
        }
      },
    },
  } as unknown as MutationCtx;

  // 1. Buyer submits seller application -> stays role "buyer" with status "menunggu_verifikasi"
  const applied = await activateHandler(sellerFlowCtx, {
    sessionToken: "tok-buyer-1234567890",
    email: "budi@umkm.id",
    password: "RahasiaSeller123!",
    businessName: "Konveksi Budi",
    businessType: "Konveksi",
    picName: "Budi UMKM",
    whatsapp: "081234567890",
    province: "Jawa Timur",
    city: "Surabaya",
    address: "Jl. Ahmad Yani No. 10",
    pickupAddress: "Gudang Belakang No. 10",
  });
  assert.equal(applied.pendingAdminApproval, true);
  assert.equal(applied.user.role, "buyer");
  assert.equal(applied.sellerProfile?.verificationStatus, "menunggu_verifikasi");

  // 2. Duplicate submission while pending is rejected
  await assert.rejects(
    () =>
      activateHandler(sellerFlowCtx, {
        sessionToken: "tok-buyer-1234567890",
        email: "budi@umkm.id",
        password: "RahasiaSeller123!",
        businessName: "Konveksi Budi",
        businessType: "Konveksi",
        picName: "Budi UMKM",
        whatsapp: "081234567890",
        province: "Jawa Timur",
        city: "Surabaya",
        address: "Jl. Ahmad Yani No. 10",
        pickupAddress: "Gudang Belakang No. 10",
      }),
    /sedang ditinjau oleh admin/i,
  );

  // 3. Admin rejects with reason -> status becomes "ditolak", role stays "buyer"
  const adminCtx = {
    db: {
      ...sellerFlowCtx.db,
      query: (table: string) => ({
        withIndex: () => ({
          unique: async () =>
            table === "sessions"
              ? { _id: "sess-admin", userId: "admin-1", expiresAt: Date.now() + 60_000 }
              : storedProfile,
        }),
      }),
    },
  } as unknown as MutationCtx;

  const rejected = await rejectSellerHandler(adminCtx, {
    sessionToken: "tok-admin-1234567890",
    userId: "buyer-applicant",
    reason: "Alamat titik pickup belum spesifik.",
  });
  assert.equal(rejected.verificationStatus, "ditolak");
  assert.equal(rejected.role, "buyer");

  // 4. Buyer fixes & re-submits -> back to "menunggu_verifikasi"
  const reapplied = await activateHandler(sellerFlowCtx, {
    sessionToken: "tok-buyer-1234567890",
    email: "budi@umkm.id",
    password: "RahasiaSeller123!",
    businessName: "Konveksi Budi",
    businessType: "Konveksi",
    picName: "Budi UMKM",
    whatsapp: "081234567890",
    province: "Jawa Timur",
    city: "Surabaya",
    address: "Jl. Ahmad Yani No. 10, Gayungan",
    pickupAddress: "Pintu Gerbang Hijau Blok B2",
  });
  assert.equal(reapplied.sellerProfile?.verificationStatus, "menunggu_verifikasi");

  // 5. Admin approves -> upgrades user to role "seller" + verifiedBadge true + audit log recorded
  const approved = await approveSellerHandler(adminCtx, {
    sessionToken: "tok-admin-1234567890",
    userId: "buyer-applicant",
    reason: "Data UMKM lengkap dan valid.",
  });
  assert.equal(approved.verificationStatus, "disetujui");
  assert.equal(approved.role, "seller");
  assert.equal(storedUser.role, "seller");
  const finalProfile = storedProfile as Record<string, unknown> | null;
  assert.equal(finalProfile?.verifiedBadge, true);
  assert.equal(auditLogs.length, 2);
  assert.equal(auditLogs[0].decision, "tolak_seller");
  assert.equal(auditLogs[1].decision, "setujui_seller");

  // Production ConvexError puts user message in `.data` while `.message` is redacted to `[Request ID: ...] Server Error`
  const prodConvexErr = Object.assign(new Error("[Request ID: c167f744d68a1a53] Server Error"), {
    data: "Pengajuan toko UMKM Anda sudah masuk dan sedang ditinjau oleh admin. Harap tunggu hasil verifikasi.",
  });
  assert.equal(
    extractConvexErrorMessage(prodConvexErr),
    "Pengajuan toko UMKM Anda sudah masuk dan sedang ditinjau oleh admin. Harap tunggu hasil verifikasi.",
  );
  assert.match(
    extractConvexErrorMessage(new Error("[Request ID: abc123] Server Error")),
    /kesalahan saat memproses permintaan/i,
  );
});

test("Full-stack fixes: reviews lifecycle, organic 15km radius, avatar storage URL, persisted reviewerObservation/address, and AI upcycling parser", async () => {
  // 1. Organic 15 km radius enforcement in computeDeliveryOptions
  const farOrganic = computeDeliveryOptions({
    category: "organik",
    allowedMethods: ["pickup", "kurir_lokal"],
    sellerCity: "Surabaya",
    sellerProvince: "Jawa Timur",
    buyerCity: "Surabaya",
    buyerProvince: "Jawa Timur",
    qty: 2,
    unit: "kg",
    estimatedDistanceKm: 18,
  });
  const farLocal = farOrganic.find((o) => o.method === "kurir_lokal");
  assert.equal(farLocal?.available, false);
  assert.match(farLocal?.reason ?? "", /15 km/i);

  const nearOrganic = computeDeliveryOptions({
    category: "organik",
    allowedMethods: ["pickup", "kurir_lokal"],
    sellerCity: "Surabaya",
    sellerProvince: "Jawa Timur",
    buyerCity: "Surabaya",
    buyerProvince: "Jawa Timur",
    qty: 2,
    unit: "kg",
    estimatedDistanceKm: 10,
  });
  assert.equal(nearOrganic.find((o) => o.method === "kurir_lokal")?.available, true);

  // 2. files.confirmUpload returns signed storage URL for avatars
  const confirmHandler = (confirmUpload as unknown as {
    _handler: (ctx: MutationCtx, args: { sessionToken: string; storageId: string }) => Promise<{ storageId: string; url: string | null }>;
  })._handler;
  const confirmCtx = {
    db: {
      system: { get: async () => ({ contentType: "image/jpeg", size: 1024 }) },
      query: (table: string) => ({
        withIndex: () => ({
          unique: async () =>
            table === "sessions"
              ? { userId: "buyer-1", expiresAt: Date.now() + 60_000 }
              : null,
        }),
      }),
      get: async () => ({ _id: "buyer-1", role: "buyer", status: "active", emailVerified: true }),
      insert: async () => "uf-new",
    },
    storage: {
      getUrl: async () => "https://first-capybara-999.convex.cloud/api/storage/avatar-1",
    },
  } as unknown as MutationCtx;
  const confirmed = await confirmHandler(confirmCtx, {
    sessionToken: "tok-buyer-1234567890",
    storageId: "storage-avatar-1",
  });
  assert.equal(confirmed.url, "https://first-capybara-999.convex.cloud/api/storage/avatar-1");

  // 3. reviews.createReview enforces buyer ownership, completed status, rating bounds, and uniqueness
  const createRevHandler = (createReview as unknown as {
    _handler: (ctx: MutationCtx, args: Record<string, unknown>) => Promise<Record<string, unknown>>;
  })._handler;
  const listRevHandler = (listByListing as unknown as {
    _handler: (ctx: MutationCtx, args: { listingId: string; limit?: number }) => Promise<{
      averageRating: number | null;
      reviewCount: number;
      distribution: Record<number, number>;
      items: Array<{ rating: number; comment: string }>;
    }>;
  })._handler;

  const storedReviews: Array<Record<string, unknown>> = [];
  let orderStatusMock: string = "dibayar";
  const revCtx = {
    db: {
      query: (table: string) => ({
        withIndex: () => ({
          unique: async () => {
            if (table === "sessions") {
              return { userId: "buyer-1", expiresAt: Date.now() + 60_000 };
            }
            if (table === "reviews") {
              return storedReviews.find((r) => r.orderId === "ord-done-1") ?? null;
            }
            return null;
          },
          order: () => ({
            take: async () => [...storedReviews].reverse(),
          }),
        }),
      }),
      get: async (table: string) => {
        if (table === "users") {
          return { _id: "buyer-1", name: "Rina Pembeli", role: "buyer", status: "active" };
        }
        if (table === "orders") {
          return {
            _id: "ord-done-1",
            buyerId: "buyer-1",
            sellerId: "seller-1",
            listingId: "listing-1",
            status: orderStatusMock,
          };
        }
        return null;
      },
      insert: async (table: string, doc: Record<string, unknown>) => {
        if (table !== "reviews") return `${table}-1`;
        const id = `rev-${storedReviews.length + 1}`;
        storedReviews.push({ _id: id, ...doc });
        return id;
      },
    },
  } as unknown as MutationCtx;

  await assert.rejects(
    () =>
      createRevHandler(revCtx, {
        sessionToken: "tok-buyer-1234567890",
        orderId: "ord-done-1",
        rating: 5,
        comment: "Belum selesai tapi coba ulas",
      }),
    /berstatus selesai/i,
  );

  orderStatusMock = "selesai";
  await assert.rejects(
    () =>
      createRevHandler(revCtx, {
        sessionToken: "tok-buyer-1234567890",
        orderId: "ord-done-1",
        rating: 6,
        comment: "Rating diluar batas",
      }),
    /antara 1 sampai 5/i,
  );

  const createdRev = await createRevHandler(revCtx, {
    sessionToken: "tok-buyer-1234567890",
    orderId: "ord-done-1",
    rating: 5,
    comment: "Kayu kering bagus dan penjual ramah.",
  });
  assert.equal(createdRev.rating, 5);

  await assert.rejects(
    () =>
      createRevHandler(revCtx, {
        sessionToken: "tok-buyer-1234567890",
        orderId: "ord-done-1",
        rating: 4,
        comment: "Coba ulas dua kali",
      }),
    /sudah pernah anda ulas/i,
  );

  const listedRevs = await listRevHandler(revCtx, { listingId: "listing-1" });
  assert.equal(listedRevs.reviewCount, 1);
  assert.equal(listedRevs.averageRating, 5);
  assert.equal(listedRevs.distribution[5], 1);

  // 4. profiles.updateSellerProfile persists users.address and admin.saveReviewNotes persists reviewerObservation
  const updateSellerHandler = (updateSellerProfile as unknown as {
    _handler: (ctx: MutationCtx, args: Record<string, unknown>) => Promise<unknown>;
  })._handler;
  let patchedUserAddress: unknown = null;
  const sellerProfileCtx = {
    db: {
      query: (table: string) => ({
        withIndex: () => ({
          unique: async () =>
            table === "sessions"
              ? { userId: "seller-1", expiresAt: Date.now() + 60_000, sellerVerifiedAt: Date.now() - 1_000 }
              : { _id: "sp-1", userId: "seller-1", verifiedBadge: true, verificationStatus: "disetujui" },
        }),
      }),
      get: async () => ({
        _id: "seller-1",
        name: "Siti",
        email: "siti@umkm.id",
        role: "seller",
        status: "active",
        province: "Jawa Timur",
        city: "Surabaya",
        whatsapp: "08123456789",
        onboarded: true,
        createdAt: 1,
      }),
      patch: async (table: string, _id: string, data: Record<string, unknown>) => {
        if (table === "users") patchedUserAddress = data.address;
      },
    },
  } as unknown as MutationCtx;
  await updateSellerHandler(sellerProfileCtx, {
    sessionToken: "tok-seller-1234567890",
    businessName: "Mebel Siti",
    businessType: "Furnitur",
    picName: "Siti",
    province: "Jawa Timur",
    city: "Surabaya",
    address: "Jl. Pemuda No. 88, Surabaya",
    pickupAddress: "Gudang Belakang Blok A",
    operationalHours: "08.00-17.00 WIB",
  });
  assert.equal(patchedUserAddress, "Jl. Pemuda No. 88, Surabaya");

  const saveNotesHandler = (saveReviewNotes as unknown as {
    _handler: (ctx: MutationCtx, args: Record<string, unknown>) => Promise<unknown>;
  })._handler;
  let patchedObservation: unknown = null;
  const obsCtx = {
    db: {
      query: () => ({
        withIndex: () => ({
          unique: async () => ({ userId: "admin-1", expiresAt: Date.now() + 60_000 }),
        }),
      }),
      get: async (table: string) =>
        table === "users"
          ? { _id: "admin-1", role: "admin", status: "active" }
          : {
              _id: "listing-1",
              status: "menunggu_verifikasi",
              category: "kayu",
              condition: "kering",
              cleanliness: "bersih",
              declaredFreeOfProhibited: true,
            },
      patch: async (_table: string, _id: string, data: Record<string, unknown>) => {
        patchedObservation = data.reviewerObservation;
      },
      insert: async () => "log-1",
    },
  } as unknown as MutationCtx;
  await saveNotesHandler(obsCtx, {
    sessionToken: "tok-admin-1234567890",
    listingId: "listing-1",
    reviewerObservation: { origin: "Workshop kayu bersih", moisture: "dry", chemicalTreatment: false },
  });
  assert.deepEqual(patchedObservation, {
    origin: "Workshop kayu bersih",
    moisture: "dry",
    chemicalTreatment: false,
  });

  // 5. parseUpcyclingAnalyzePayload parses valid JSON, strips em-dashes, and blocks B3 fail-closed
  const parsedSafe = parseUpcyclingAnalyzePayload(
    "```json\n" +
      JSON.stringify({
        safetyStatus: "safe",
        safetyWarning: null,
        detectedCategory: "wood",
        analysisSummary: "Kayu jati kering — cocok untuk kerajinan.",
        materialType: "Kayu jati",
        characteristics: "Kering, serat halus",
        potential: "Nampan & rak dinding",
        recommendationsSubtitle: "Tiga ide olahan kayu.",
        ideas: [
          {
            title: "Nampan Saji",
            difficulty: "Mudah",
            description: "Nampan kayu — rapi untuk kafe.",
            guideSubtitle: "Langkah membuat nampan.",
            steps: [
              { title: "Potong", detail: "Potong bilah seragam." },
              { title: "Amplas", detail: "Haluskan tepi kayu." },
            ],
            tools: ["Gergaji", "Amplas", "Lem kayu"],
            estimatedTime: "60 menit",
            timeNote: "Tunggu lem kering.",
          },
        ],
      }) +
      "\n```",
    "wood",
  );
  assert.ok(parsedSafe);
  assert.equal(parsedSafe.safetyStatus, "safe");
  assert.equal(parsedSafe.analysisSummary.includes("\u2014"), false);
  assert.equal(parsedSafe.ideas.length, 1);

  const parsedBlocked = parseUpcyclingAnalyzePayload(
    JSON.stringify({
      safetyStatus: "blocked",
      safetyWarning: "Jeriken bekas pestisida termasuk kemasan B3 berbahaya.",
      detectedCategory: "plastic",
      analysisSummary: "Terdeteksi kemasan bahan kimia berbahaya.",
      ideas: [
        {
          title: "Should Be Stripped",
          difficulty: "Mudah",
          description: "Must not survive blocked guardrail",
          steps: [{ title: "X", detail: "Y" }],
        },
      ],
    }),
    "plastic",
  );
  assert.ok(parsedBlocked);
  assert.equal(parsedBlocked.safetyStatus, "blocked");
  assert.deepEqual(parsedBlocked.ideas, []);
  assert.match(parsedBlocked.safetyWarning ?? "", /B3/i);
});

test("Haversine geo resolver and distance-based shipping scale accurately by city, coordinates, and weight", () => {
  // Semarang to Jakarta is ~400-415 km straight-line Haversine
  const smg = resolveCityCoordinates("Kota Semarang", "Jawa Tengah");
  const jkt = resolveCityCoordinates("Jakarta Pusat", "DKI Jakarta");
  const solo = resolveCityCoordinates("Surakarta", "Jawa Tengah");
  assert.ok(smg && jkt && solo);

  const smgToJkt = haversineDistanceKm(smg, jkt);
  const smgToSolo = haversineDistanceKm(smg, solo);
  assert.ok(smgToJkt > 380 && smgToJkt < 430, `Expected Semarang-Jakarta ~405km, got ${smgToJkt}`);
  assert.ok(smgToSolo > 60 && smgToSolo < 95, `Expected Semarang-Solo ~78km, got ${smgToSolo}`);
  assert.ok(smgToJkt > smgToSolo);

  // Coordinate validator rejects invalid / half-specified coords
  assert.throws(() => validateOptionalCoordinates(-6.9, undefined), /valid/i);
  assert.throws(() => validateOptionalCoordinates(95, 110), /rentang/i);
  assert.deepEqual(validateOptionalCoordinates(-6.9932, 110.4203), { lat: -6.9932, lng: 110.4203 });

  // Intercity shipping fee increases with distance (Semarang->Jakarta > Semarang->Solo)
  const toSolo = computeDeliveryOptions({
    category: "kayu",
    allowedMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    sellerCity: "Semarang",
    sellerProvince: "Jawa Tengah",
    buyerCity: "Solo",
    buyerProvince: "Jawa Tengah",
    qty: 5,
    unit: "kg",
  });
  const toJakarta = computeDeliveryOptions({
    category: "kayu",
    allowedMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    sellerCity: "Semarang",
    sellerProvince: "Jawa Tengah",
    buyerCity: "Jakarta Pusat",
    buyerProvince: "DKI Jakarta",
    qty: 5,
    unit: "kg",
  });
  const toJakartaHeavy = computeDeliveryOptions({
    category: "kayu",
    allowedMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    sellerCity: "Semarang",
    sellerProvince: "Jawa Tengah",
    buyerCity: "Jakarta Pusat",
    buyerProvince: "DKI Jakarta",
    qty: 20,
    unit: "kg",
  });

  const soloExp = toSolo.find((o) => o.method === "ekspedisi_antarkota")!;
  const jktExp = toJakarta.find((o) => o.method === "ekspedisi_antarkota")!;
  const jktHeavyExp = toJakartaHeavy.find((o) => o.method === "ekspedisi_antarkota")!;

  assert.equal(soloExp.distanceSource, "city_lookup");
  assert.equal(jktExp.distanceSource, "city_lookup");
  assert.ok(jktExp.distanceKm > soloExp.distanceKm);
  assert.ok(jktExp.feeIdr > soloExp.feeIdr, "Longer distance must cost more");
  assert.ok(jktHeavyExp.feeIdr > jktExp.feeIdr, "Heavier shipment must cost more");

  // Explicit coordinates on same-city organic exceeding 15km blocks kurir_lokal
  const organicFarCoords = computeDeliveryOptions({
    category: "organik",
    allowedMethods: ["pickup", "kurir_lokal"],
    sellerCity: "Semarang",
    sellerProvince: "Jawa Tengah",
    sellerLat: -6.96,
    sellerLng: 110.48,
    buyerCity: "Semarang",
    buyerProvince: "Jawa Tengah",
    buyerLat: -7.12,
    buyerLng: 110.35,
    qty: 3,
    unit: "kg",
  });
  const localOrg = organicFarCoords.find((o) => o.method === "kurir_lokal")!;
  assert.equal(localOrg.distanceSource, "coordinates");
  assert.ok(localOrg.distanceKm > 15);
  assert.equal(localOrg.available, false);
});

test("Dampak aggregate computes kg diverted, conservative CO2e saved, active UMKM, and active cities", async () => {
  assert.equal(estimateCo2SavedKg("organik", 10), 9);
  assert.equal(estimateCo2SavedKg("kain", 10), 36);
  assert.equal(estimateCo2SavedKg("plastik", 5), 10);
  assert.equal(estimateCo2SavedKg("kayu", 0), 0);

  const now = Date.now();
  const impactHandler = (getPlatformImpact as unknown as {
    _handler: (ctx: QueryCtx, args: { period?: "all" | "7d" | "30d" }) => Promise<{
      summary: {
        totalKgDiverted: number;
        estimatedCo2SavedKg: number;
        completedOrdersCount: number;
        nonKgOrdersCount: number;
        activeSellersCount: number;
        activeListingsCount: number;
        activeCitiesCount: number;
        totalAvailableStockKg: number;
      };
      byCategory: Array<{ category: string; kgDiverted: number; estimatedCo2SavedKg: number }>;
    }>;
  })._handler;

  const fakeCtx = {
    db: {
      query: (table: string) => ({
        withIndex: () => ({
          order: () => ({
            take: async () =>
              table === "orders"
                ? [
                    {
                      qty: 10,
                      unitSnapshot: "kg",
                      categorySnapshot: "kain",
                      subtotal: 120_000,
                      sellerCitySnapshot: "Semarang",
                      sellerProvinceSnapshot: "Jawa Tengah",
                      completedAt: now - 1000,
                      createdAt: now - 2000,
                      isSimulation: false,
                    },
                    {
                      qty: 5,
                      unitSnapshot: "pcs",
                      categorySnapshot: "kayu",
                      subtotal: 50_000,
                      sellerCitySnapshot: "Jepara",
                      sellerProvinceSnapshot: "Jawa Tengah",
                      completedAt: now - 1000,
                      createdAt: now - 2000,
                      isSimulation: false,
                    },
                  ]
                : [
                    {
                      category: "kain",
                      status: "terbit",
                      stock: 25,
                      unit: "kg",
                      city: "Semarang",
                      expiresAt: now + 100_000,
                      isSimulation: false,
                    },
                    {
                      category: "kayu",
                      status: "terbit",
                      stock: 15,
                      unit: "kg",
                      city: "Jepara",
                      expiresAt: now + 100_000,
                      isSimulation: false,
                    },
                  ],
          }),
          take: async () => [
            { _id: "s1", role: "seller", status: "active", city: "Semarang" },
            { _id: "s2", role: "seller", status: "active", city: "Solo" },
            { _id: "s3", role: "seller", status: "suspended", city: "Bandung" },
          ],
        }),
      }),
    },
  } as unknown as QueryCtx;

  const result = await impactHandler(fakeCtx, { period: "all" });
  assert.equal(result.summary.totalKgDiverted, 10);
  assert.equal(result.summary.estimatedCo2SavedKg, 36);
  assert.equal(result.summary.completedOrdersCount, 2);
  assert.equal(result.summary.nonKgOrdersCount, 1);
  assert.equal(result.summary.activeSellersCount, 2);
  assert.equal(result.summary.activeListingsCount, 2);
  assert.equal(result.summary.activeCitiesCount, 3); // Semarang, Jepara, Solo
  assert.equal(result.summary.totalAvailableStockKg, 40);
  const kainBucket = result.byCategory.find((c) => c.category === "kain")!;
  assert.equal(kainBucket.estimatedCo2SavedKg, 36);
});

test("Sitemap query returns only active published listings and organic TTL refresh skips blocked/empty rows", async () => {
  const now = Date.now();
  const sitemapHandler = (listPublicForSitemap as unknown as {
    _handler: (ctx: QueryCtx, args: { limit?: number }) => Promise<Array<{ _id: string }>>;
  })._handler;

  const sitemapCtx = {
    db: {
      query: (table: string) => ({
        withIndex: () => ({
          order: () => ({
            take: async () =>
              table === "listings"
                ? [
                    { _id: "pub-ok", sellerId: "s-active", status: "terbit", stock: 5, expiresAt: now + 60_000, updatedAt: now, createdAt: now },
                    { _id: "pub-exp", sellerId: "s-active", status: "terbit", stock: 5, expiresAt: now - 1_000, updatedAt: now, createdAt: now },
                    { _id: "pub-susp", sellerId: "s-susp", status: "terbit", stock: 5, expiresAt: now + 60_000, updatedAt: now, createdAt: now },
                  ]
                : [],
          }),
          unique: async () => null,
        }),
      }),
      get: async (_table: string, id: string) =>
        id === "s-active"
          ? { _id: "s-active", name: "UMKM Aktif", status: "active" }
          : { _id: "s-susp", name: "UMKM Suspend", status: "suspended" },
    },
  } as unknown as QueryCtx;

  const sitemapRows = await sitemapHandler(sitemapCtx, { limit: 200 });
  assert.deepEqual(
    sitemapRows.map((r) => r._id),
    ["pub-ok"],
  );

  // Organic TTL refresh
  const refreshHandler = (refreshOrganicListingsTtl as unknown as {
    _handler: (ctx: MutationCtx, args: { ttlHours?: number }) => Promise<{
      refreshedCount: number;
      revivedCount: number;
      skippedCount: number;
      ttlHours: number;
    }>;
  })._handler;

  const patchedIds: string[] = [];
  let scheduledCalls = 0;
  let queryCall = 0;
  const refreshCtx = {
    db: {
      query: () => ({
        withIndex: () => ({
          take: async () => {
            queryCall += 1;
            if (queryCall === 1) {
              return [
                { _id: "org-live", status: "terbit", stock: 10, safetyDecision: "lolos_awal" },
                { _id: "org-blocked", status: "terbit", stock: 10, safetyDecision: "diblokir" },
              ];
            }
            return [
              { _id: "org-expired", status: "kedaluwarsa", stock: 8, safetyDecision: "lolos_awal" },
              { _id: "org-empty", status: "kedaluwarsa", stock: 0, safetyDecision: "lolos_awal" },
            ];
          },
        }),
      }),
      patch: async (_table: string, id: string) => {
        patchedIds.push(id);
      },
    },
    scheduler: {
      runAfter: async () => {
        scheduledCalls += 1;
      },
    },
  } as unknown as MutationCtx;

  const refreshRes = await refreshHandler(refreshCtx, {});
  assert.equal(refreshRes.ttlHours, 48);
  assert.equal(refreshRes.refreshedCount, 2);
  assert.equal(refreshRes.revivedCount, 1);
  assert.equal(refreshRes.skippedCount, 2);
  assert.deepEqual(patchedIds, ["org-live", "org-expired"]);
  assert.equal(scheduledCalls, 2);
});

test("Security audit: HTTP responses include hardening headers and checkEnvReadiness requires admin role", async () => {
  const errRes = handleError(new Error("boom"));
  assert.equal(errRes.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(errRes.headers.get("X-Frame-Options"), "DENY");
  assert.equal(errRes.headers.get("Cache-Control"), "no-store");
  assert.equal(errRes.headers.get("Referrer-Policy"), "no-referrer");

  const readinessHandler = (checkEnvReadiness as unknown as {
    _handler: (ctx: QueryCtx, args: { sessionToken: string }) => Promise<{ ok: boolean; warnings: string[] }>;
  })._handler;

  const buyerCtx = {
    db: {
      query: () => ({
        withIndex: () => ({
          unique: async () => ({ userId: "b1", expiresAt: Date.now() + 60_000 }),
        }),
      }),
      get: async () => ({ _id: "b1", role: "buyer", status: "active" }),
    },
  } as unknown as QueryCtx;

  await assert.rejects(
    () => readinessHandler(buyerCtx, { sessionToken: "buyer-session-token-123456" }),
    /tidak memiliki izin/i,
  );

  const adminCtx = {
    db: {
      query: () => ({
        withIndex: () => ({
          unique: async () => ({ userId: "a1", expiresAt: Date.now() + 60_000 }),
        }),
      }),
      get: async () => ({ _id: "a1", role: "admin", status: "active" }),
    },
  } as unknown as QueryCtx;

  const adminRes = await readinessHandler(adminCtx, { sessionToken: "admin-session-token-123456" });
  assert.equal(adminRes.ok, true);
  assert.ok(Array.isArray(adminRes.warnings));
});
