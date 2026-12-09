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
  escapeHtml,
  generateOtpCode,
  hashPassword,
  sanitizeAvatarUrl,
  sha256Hex,
  validateSafePhotoUrl,
  verifyPassword,
} from "../convex/lib/security";
import { analyzeMaterial, generateUpcycling, type AnalyzeMaterialOutput, type GenerateUpcyclingOutput } from "../convex/ai";
import { saveDraft, createAndSubmit, updateMine } from "../convex/listings";
import { resolveUserAndRateLimit, saveAiResultOnListing } from "../convex/aiInternal";
import { approveMaterial } from "../convex/admin";
import { loginDemo, requestPasswordReset, verifyEmailByCode } from "../convex/auth";
import { cancelOrder, simulatePay } from "../convex/orders";
import { toggle as toggleFavorite } from "../convex/favorites";
import { resetDemoData } from "../convex/seed";
import { detectImageMagicMime } from "../src/lib/server/ai-route-guard";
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
      query: () => ({
        withIndex: () => ({
          unique: async () => ({
            _id: "user-1",
            name: "Korban",
            email: "victim@example.com",
            whatsapp: "08123456789",
            role: "seller",
            status: "active",
            emailVerified: true,
          }),
        }),
      }),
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
