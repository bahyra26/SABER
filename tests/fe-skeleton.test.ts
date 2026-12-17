import assert from "node:assert/strict";
import { test } from "node:test";
import { createMockApi } from "../src/lib/api/mock-adapter";
import { createRealApi } from "../src/lib/api/real-adapter";
import {
  aggregatePhotoAnalyses,
  assessClassification,
  buildGeminiFallbackScores,
  mergeVisualSafety,
} from "../src/lib/ai/classification-policy";
import {
  buildMaterialChatContext,
  buildMaterialStarterPrompts,
  buildOpeningAssistantMessage,
  buildUpcyclingSystemPrompt,
  sanitizeNoEmDash,
  validateUpcyclingChatPayload,
} from "../src/lib/ai/upcycling-chat";
import {
  MOCK_REVISED_POLICY_CONFIG,
  detectProhibitedHazardSignals,
  evaluateAdminSafetyVerdict,
} from "../src/lib/policy/mock-revised-policy";
import { createInitialMockStore } from "../src/mocks/store";
import { buildAuthHref, sanitizeNextPath } from "../src/lib/utils/auth-redirect";
import {
  DETAIL_PREVIEW_SLUG,
  STATIC_PREVIEW_MATERIAL,
  UPCYCLING_CATEGORY_PRESETS,
} from "../src/lib/static/figma-hifi-data";
import { AppServiceError, cleanBackendErrorMessage } from "../src/types/domain";

const HOUR_MS = 3_600_000;

test("marketplace filters paper separately from other material categories", async () => {
  const { store, api } = makeHarness();
  await api.auth.signInDemo("buyer-1");
  const published = await api.materials.listPublished({ limit: 50 });
  assert(published.items.length >= 2);
  const original = store.materials.find((item) => item.id === published.items[0].id)!;
  const paper = { ...original, id: "test-paper", category: "paper" as const, name: "Kardus bersih" };
  store.materials.push(paper);
  const filtered = await api.materials.listPublished({ category: "paper", limit: 50 });
  assert.deepEqual(filtered.items.map((item) => item.id), [paper.id]);
  const other = await api.materials.listPublished({ category: original.category, limit: 50 });
  assert(other.items.some((item) => item.id === original.id));
  assert(other.items.every((item) => item.category !== "paper"));
  const all = await api.materials.listPublished({ category: "all", limit: 50 });
  assert(all.items.some((item) => item.id === paper.id));
});

function makeHarness(startMs = Date.UTC(2026, 11, 4, 8, 0, 0)) {
  let clock = startMs;
  const store = createInitialMockStore(startMs);
  const api = createMockApi({ store, now: () => ++clock });
  return {
    store,
    api,
    nowMs: () => clock,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

test("auth respects roles, seller registration & UMKM onboarding, buyer onboarding, admin separation, and real fail-closed", async () => {
  const { api } = makeHarness();

  await assert.rejects(() => api.auth.signIn("buyer@saber.demo", "wrongpass"), (err: unknown) =>
    err instanceof AppServiceError && err.code === "UNAUTHENTICATED",
  );
  await assert.rejects(() => api.auth.signIn("suspended@saber.demo", "demo1234"), (err: unknown) =>
    err instanceof AppServiceError && err.code === "FORBIDDEN",
  );

  // UI hint cannot elevate a buyer to seller
  const buyer = await api.auth.signIn("buyer@saber.demo", "demo1234", "seller");
  assert.equal(buyer.role, "buyer");
  assert.equal(buyer.profileCompleted, true);

  // Admin login rejects non-admin accounts
  await assert.rejects(() => api.auth.signInAdmin("seller@saber.demo", "demo1234"), (err: unknown) =>
    err instanceof AppServiceError && err.code === "FORBIDDEN",
  );

  // Public seller registration provisions seller with profileCompleted=false -> UMKM onboarding
  const regSeller = await api.auth.signUpSeller({
    name: "Pak Eko",
    email: "eko@umkm.id",
    phone: "081200001122",
    password: "password123",
  });
  assert.equal(regSeller.role, "seller");
  assert.equal(regSeller.profileCompleted, false);

  const onboardedSeller = await api.profiles.completeSellerProfile({
    businessName: "Konveksi Eko",
    picName: "Pak Eko",
    businessType: "Konveksi",
    phone: "081200001122",
    city: "Surabaya",
    address: "Jl. Rungkut Industri No. 10, Surabaya",
    pickupLocation: "Pintu gudang sisi timur",
  });
  assert.equal(onboardedSeller.profileCompleted, true);
  assert.equal(onboardedSeller.city, "Surabaya");

  // Buyer registration + onboarding
  const registered = await api.auth.signUpBuyer({
    name: "Pembeli Baru",
    email: "baru@example.id",
    phone: "081234500000",
    password: "password123",
  });
  assert.equal(registered.role, "buyer");
  assert.equal(registered.profileCompleted, false);

  const onboardedBuyer = await api.profiles.completeBuyerProfile({
    name: "Pembeli Baru",
    phone: "081234500000",
    buyerType: "perajin",
    city: "Surabaya",
    address: "Jl. Pemuda No. 1",
    materialInterests: ["textile"],
  });
  assert.equal(onboardedBuyer.profileCompleted, true);

  // Real mode fails closed for missing auth/endpoints
  const real = createRealApi();
  assert.equal(await real.auth.me(), null);
  await assert.rejects(() => real.auth.signInDemo("seller-1"), (err: unknown) =>
    err instanceof AppServiceError && err.code === "FORBIDDEN",
  );
  await assert.rejects(() => real.auth.signUpSeller({
    name: "Test",
    email: "t@e.id",
    phone: "0812",
    password: "password123",
  }), (err: unknown) => err instanceof AppServiceError && err.code === "UNAVAILABLE");
  await assert.rejects(() => real.materials.listExpiredPublic(), (err: unknown) =>
    err instanceof AppServiceError && err.code === "UNAVAILABLE",
  );
  await assert.rejects(() => real.impact.getSellerImpact("all"), (err: unknown) =>
    err instanceof AppServiceError && err.code === "UNAVAILABLE",
  );
});

test("seller mandatory declaration, production timestamp, automatic expiry from uploadedAt, and pending expiry lock", async () => {
  const baseMs = Date.UTC(2026, 11, 4, 8, 0, 0);
  const { api, advance } = makeHarness(baseMs);
  await api.auth.signInDemo("seller-1");

  // Draft allowed without declaration & without generatedAt
  const draft = await api.materials.saveDraft({
    name: "Draf Uji Tanpa Deklarasi",
    description: "",
    category: "organic",
    subtype: "kulit_pisang",
    imageUrls: ["data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E"],
    quantity: 5,
    unit: "kg",
    pricePerUnit: 2000,
    minimumOrder: 1,
    city: "Surabaya",
    pickupAddress: "",
    availableHours: "08.00-12.00",
    generatedAt: null,
    conditionNote: "Segar",
    declaredFreeOfProhibitedMaterials: false,
  });
  assert.equal(draft.status, "draft");
  assert.equal(draft.uploadedAt, null);

  // Submitting existing undeclared draft fails
  await assert.rejects(
    () => api.materials.submitForReview(draft.id, "req-fail-decl"),
    (err: unknown) => err instanceof AppServiceError && err.code === "VALIDATION",
  );

  // Future generatedAt fails on submit
  await assert.rejects(
    () =>
      api.materials.createAndSubmit(
        {
          name: "Masa Depan",
          description: "Uji tanggal masa depan",
          category: "organic",
          imageUrls: ["data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E"],
          quantity: 5,
          unit: "kg",
          pricePerUnit: 2000,
          minimumOrder: 1,
          city: "Surabaya",
          pickupAddress: "Jl. Industri Surabaya",
          availableHours: "08.00-12.00",
          generatedAt: baseMs + 5 * HOUR_MS,
          conditionNote: "Segar",
          declaredFreeOfProhibitedMaterials: true,
        },
        "req-future-date",
      ),
    (err: unknown) =>
      err instanceof AppServiceError &&
      err.code === "VALIDATION" &&
      Boolean(err.fieldErrors?.generatedAt),
  );

  // Valid perishable submission -> auto 24h expiry from uploadedAt & pickup/instant/same-day only
  const cleanPerishable = await api.materials.createAndSubmit(
    {
      name: "Ampas Teh Kafe Bersih",
      description: "Ampas teh baru seduh untuk kompos",
      category: "organic",
      subtype: "produce_scraps",
      imageUrls: ["data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E"],
      quantity: 4,
      unit: "kg",
      pricePerUnit: 1500,
      minimumOrder: 1,
      city: "Surabaya",
      pickupAddress: "Jl. Industri Surabaya",
      availableHours: "08.00-12.00 WIB",
      generatedAt: baseMs - 2 * HOUR_MS,
      conditionNote: "Lembap alami, bukan untuk konsumsi",
      intendedUse: "composting",
      declaredFreeOfProhibitedMaterials: true,
      sellerReport: {
        origin: "Kafe lokal",
        materialSubtype: "produce_scraps",
        moisture: "damp",
        storageConditions: "protected",
        storageDays: 0,
        risks: {
          medical_waste: false,
          sharps: false,
          hazardous_chemical_residue: false,
          unknown_chemical_container: false,
          potential_contamination: false,
          prohibited_material: false,
          other_safety_concern: false,
        },
        observations: {
          visible_stains: "not_observed",
          visible_dirt: "not_observed",
          wet_appearance: "not_observed",
          suspected_mold: "not_observed",
          discoloration: "not_observed",
          visible_decay: "not_observed",
          physical_damage: "not_observed",
        },
      },
    },
    "req-valid-organic",
  );
  assert.equal(cleanPerishable.characteristics, "perishable");
  assert(cleanPerishable.uploadedAt !== null && cleanPerishable.expiresAt !== null);
  assert.equal(
    cleanPerishable.expiresAt - cleanPerishable.uploadedAt,
    MOCK_REVISED_POLICY_CONFIG.perishableDurationMs,
  );
  assert.deepEqual(cleanPerishable.deliveryMethods, ["pickup", "instant_local", "same_day_local"]);

  const originalUploadedAt = cleanPerishable.uploadedAt;
  const originalExpiresAt = cleanPerishable.expiresAt;

  // Editing later NEVER extends expiresAt or resets uploadedAt
  advance(5 * HOUR_MS);
  const edited = await api.materials.update(cleanPerishable.id, {
    name: "Ampas Teh Kafe Bersih (Update Deskripsi)",
    description: "Ampas teh baru seduh untuk kompos",
    category: "organic",
    subtype: "produce_scraps",
    imageUrls: cleanPerishable.imageUrls,
    quantity: 4,
    unit: "kg",
    pricePerUnit: 1500,
    minimumOrder: 1,
    city: "Surabaya",
    pickupAddress: "Jl. Industri Surabaya",
    availableHours: "08.00-12.00 WIB",
    generatedAt: cleanPerishable.generatedAt,
    conditionNote: "Lembap alami",
    intendedUse: "composting",
    declaredFreeOfProhibitedMaterials: true,
    sellerReport: cleanPerishable.sellerReport,
    expectedVersion: cleanPerishable.version,
  });
  assert.equal(edited.uploadedAt, originalUploadedAt);
  assert.equal(edited.expiresAt, originalExpiresAt);

  // Admin approval NEVER resets expiresAt
  await api.auth.signInDemo("admin-1");
  const approved = await api.admin.approveMaterial({
    materialId: edited.id,
    notes: "Disetujui cepat sebelum 24 jam",
    expectedVersion: edited.version,
  });
  assert.equal(approved.expiresAt, originalExpiresAt);

  // Pending item already expired before review cannot be approved
  await assert.rejects(
    () => api.admin.approveMaterial({ materialId: "mat-pending-expired" }),
    (err: unknown) => err instanceof AppServiceError && err.code === "EXPIRED",
  );

  // Advancing injected clock past approved 24h boundary removes listing from active catalog & checkout
  advance(20 * HOUR_MS);
  const activeCatalog = await api.materials.listPublished({ limit: 50 });
  assert.equal(activeCatalog.items.some((m) => m.id === approved.id), false);
});

test("revised 6-blacklist overlay blocks moldy compost & hazardous packaging and suppresses upcycling", async () => {
  const { api } = makeHarness();
  await api.auth.signInDemo("admin-1");

  // 1. Severe decay/mold blocks publication even though Phase 8 compost score >= 75
  const moldy = await api.admin.getMaterialReview("mat-blocked-mold");
  assert(moldy !== null);
  assert((moldy.intelligence.suitability?.score ?? 0) >= 75);
  assert.equal(moldy.policyOverlay.status, "blocked");
  assert(moldy.policyOverlay.rulesetDiffNotes.length > 0);
  await assert.rejects(
    () => api.admin.approveMaterial({ materialId: "mat-blocked-mold" }),
    (err: unknown) => err instanceof AppServiceError && err.code === "POLICY_BLOCKED",
  );

  // 2. Hazardous chemical packaging blocks publication
  await assert.rejects(
    () => api.admin.approveMaterial({ materialId: "mat-blocked-packaging" }),
    (err: unknown) => err instanceof AppServiceError && err.code === "POLICY_BLOCKED",
  );

  // 3. Medical waste & incomplete evidence also stay unapprovable
  await assert.rejects(
    () => api.admin.approveMaterial({ materialId: "mat-blocked-1" }),
    (err: unknown) => err instanceof AppServiceError && err.code === "POLICY_BLOCKED",
  );
  await assert.rejects(
    () => api.admin.approveMaterial({ materialId: "mat-pending-glass" }),
    (err: unknown) => err instanceof AppServiceError && err.code === "VALIDATION",
  );

  // Clean pending denim approves and enters buyer marketplace
  const approvedDenim = await api.admin.approveMaterial({
    materialId: "mat-pending-1",
    notes: "Lolos pemeriksaan lengkap",
  });
  assert.equal(approvedDenim.status, "published");
  assert.equal(approvedDenim.characteristics, "dry_durable");
  assert.deepEqual(approvedDenim.deliveryMethods, ["pickup", "local_courier"]);

  // Buyer views
  await api.auth.signInDemo("buyer-1");
  const blockedMoldRec = await api.ai.getRecommendations("mat-blocked-mold");
  assert.equal(blockedMoldRec.recommendationMode, "blocked");
  assert.equal(blockedMoldRec.recommendations.length, 0);

  const incompleteRec = await api.ai.getRecommendations("mat-pending-incomplete");
  assert.equal(incompleteRec.recommendationMode, "review_only");
});

test("inactive expired public summaries exclude blocked/pending/rejected and enforce non-purchasable guards", async () => {
  const { api } = makeHarness();
  await api.auth.signInDemo("buyer-1");

  const active = await api.materials.listPublished({ limit: 50 });
  assert.equal(active.items.some((m) => m.id === "mat-expired-1"), false);
  assert.equal(active.items.some((m) => m.id === "mat-soldout-1"), false);
  assert.equal(active.items.some((m) => m.id === "mat-blocked-mold"), false);

  const expiredPublic = await api.materials.listExpiredPublic({ limit: 50 });
  const exp = expiredPublic.items.find((m) => m.id === "mat-expired-1");
  assert(exp !== undefined);
  assert.equal(exp.canPurchase, false);
  assert.equal("sellerReport" in exp, false);
  assert.equal("pickupAddress" in exp, false);
  assert.equal(expiredPublic.items.some((m) => m.id === "mat-blocked-1"), false);
  assert.equal(expiredPublic.items.some((m) => m.id === "mat-pending-1"), false);

  await assert.rejects(() => api.cart.addItem("mat-expired-1", 1), (err: unknown) =>
    err instanceof AppServiceError && err.code === "EXPIRED",
  );
  await assert.rejects(() => api.cart.addItem("mat-soldout-1", 1), (err: unknown) =>
    err instanceof AppServiceError && err.code === "EXPIRED",
  );
});

test("perishable courier radius/city constraints, stock atomicity, simulated payment, and impact cards", async () => {
  const { api } = makeHarness();

  // Outside-city buyer blocked from local courier
  await api.auth.signInDemo("buyer-luar-kota");
  await api.cart.addItem("mat-organic-1", 2);
  const luarDraft = await api.checkout.createDraft("seller-1");
  const luarOpts = await api.checkout.getDeliveryOptions(luarDraft.id, "Malang", null);
  assert.equal(luarOpts.find((o) => o.method === "instant_local")?.allowed, false);
  assert.equal(luarOpts.find((o) => o.method === "pickup")?.allowed, true);

  // Same-city buyer tests radius <= 15 km vs > 15 km on perishable organic item
  await api.auth.signInDemo("buyer-1");
  await api.cart.removeItem("cart-item-1");
  await api.cart.addItem("mat-organic-1", 3);
  const draft = await api.checkout.createDraft("seller-1");
  const withinOpts = await api.checkout.getDeliveryOptions(draft.id, "Surabaya", 10);
  assert.equal(withinOpts.find((o) => o.method === "instant_local")?.allowed, true);
  assert.equal(withinOpts.find((o) => o.method === "local_courier"), undefined);

  const farOpts = await api.checkout.getDeliveryOptions(draft.id, "Surabaya", 18);
  assert.equal(farOpts.find((o) => o.method === "instant_local")?.allowed, false);

  await assert.rejects(
    () =>
      api.orders.create({
        checkoutId: draft.id,
        deliveryMethod: "instant_local",
        deliveryAddress: "Jl. Darmo Permai, Surabaya",
        estimatedDistanceKm: 18,
        paymentMethodId: "demo_va",
        requestId: "ord-too-far",
      }),
    (err: unknown) => err instanceof AppServiceError && err.code === "VALIDATION",
  );

  // Idempotent order creation with distance <= 15 km deducts stock once
  const beforeOrg = await api.materials.getPublished("mat-organic-1");
  assert(beforeOrg !== null);
  const orderInput = {
    checkoutId: draft.id,
    deliveryMethod: "same_day_local" as const,
    deliveryAddress: "Jl. Darmo Permai, Surabaya",
    estimatedDistanceKm: 8,
    paymentMethodId: "demo_va",
    requestId: "ord-idemp-1",
  };
  const o1 = await api.orders.create(orderInput);
  const o2 = await api.orders.create(orderInput);
  assert.equal(o1.id, o2.id);
  assert.equal(o1.paymentMode, "simulated");
  const afterOrg = await api.materials.getPublished("mat-organic-1");
  assert.equal(afterOrg?.quantity, beforeOrg.quantity - 3);

  // Simulate payment + fulfillment -> buyer confirmReceived -> updates impact!
  await api.orders.simulatePayment(o1.id, "pay-req-1");
  await api.auth.signInDemo("seller-1");

  // Impact BEFORE new order completes: 2 fixture completed orders (3 kg + 500 g = 3.5 kg; 5 pcs not converted; Rp 45k + Rp 25k = Rp 70k; cancelled excluded)
  const sellerImpactBefore = await api.impact.getSellerImpact("all");
  assert.equal(sellerImpactBefore.mode, "simulated");
  assert.equal(sellerImpactBefore.completedOrderCount, 2);
  assert.equal(sellerImpactBefore.transferredKnownWeightKg, 3.5);
  assert.equal(sellerImpactBefore.itemsWithUnknownWeight, 1);
  assert.equal(sellerImpactBefore.estimatedSellerRevenueIdr, 70000);

  const sellerImpact7d = await api.impact.getSellerImpact("7d");
  assert.equal(sellerImpact7d.completedOrderCount, 1);
  assert.equal(sellerImpact7d.transferredKnownWeightKg, 3);
  assert.equal(sellerImpact7d.estimatedSellerRevenueIdr, 45000);

  await api.orders.accept(o1.id);
  await api.orders.markPreparing(o1.id);
  await api.orders.markReady(o1.id);
  await api.orders.markHandedOver(o1.id);

  await api.auth.signInDemo("buyer-1");
  await api.orders.confirmReceived(o1.id);

  await api.auth.signInDemo("admin-1");
  const platformImpactAfter = await api.impact.getPlatformImpact("all");
  assert.equal(platformImpactAfter.completedOrderCount, 3);
  assert.equal(platformImpactAfter.transferredKnownWeightKg, 6.5);
  assert.equal(platformImpactAfter.estimatedSellerRevenueIdr, 77500);
});

test("multi-photo AI aggregation averages consistent photos and holds inconsistent or partial-error galleries for admin review", async () => {
  const makeScores = (
    top: "organic" | "paper" | "plastic" | "textile" | "wood",
    topConf: number,
  ) => {
    const rest = (1 - topConf) / 4;
    return (["organic", "paper", "plastic", "textile", "wood"] as const)
      .map((category) => ({ category, confidence: category === top ? topConf : rest }))
      .sort((a, b) => b.confidence - a.confidence);
  };

  // 1. Two consistent textile photos -> averaged confidence stays completed
  const consistent = aggregatePhotoAnalyses([
    {
      photoIndex: 0,
      photoLabel: "Foto 1 (Utama)",
      status: "completed",
      predictedCategory: "textile",
      confidence: 0.84,
      scores: makeScores("textile", 0.84),
      provider: "wasm",
      inferenceMs: 42,
    },
    {
      photoIndex: 1,
      photoLabel: "Foto 2",
      status: "completed",
      predictedCategory: "textile",
      confidence: 0.92,
      scores: makeScores("textile", 0.92),
      provider: "wasm",
      inferenceMs: 38,
    },
  ]);
  assert.equal(consistent.status, "completed");
  assert.equal(consistent.consistency, "consistent");
  assert.equal(consistent.photoCount, 2);
  assert.equal(consistent.predictedCategory, "textile");
  assert(Math.abs(consistent.confidence - 0.88) < 1e-6);
  assert.equal(assessClassification(consistent).status, "completed");

  // 2. Conflicting photos (textile vs plastic) -> forced needs_review + inconsistent_photos
  const inconsistent = aggregatePhotoAnalyses([
    {
      photoIndex: 0,
      photoLabel: "Foto 1 (Utama)",
      status: "completed",
      predictedCategory: "textile",
      confidence: 0.9,
      scores: makeScores("textile", 0.9),
      provider: "wasm",
      inferenceMs: 40,
    },
    {
      photoIndex: 1,
      photoLabel: "Foto 2",
      status: "completed",
      predictedCategory: "plastic",
      confidence: 0.88,
      scores: makeScores("plastic", 0.88),
      provider: "wasm",
      inferenceMs: 40,
    },
  ]);
  assert.equal(inconsistent.status, "needs_review");
  assert.equal(inconsistent.consistency, "inconsistent");
  assert.deepEqual(inconsistent.disagreedCategories, ["textile", "plastic"]);
  assert.equal(assessClassification(inconsistent).reason, "inconsistent_photos");

  // 3. Partial error -> forced needs_review + partial_photo_error
  const partialErr = aggregatePhotoAnalyses([
    {
      photoIndex: 0,
      photoLabel: "Foto 1 (Utama)",
      status: "completed",
      predictedCategory: "wood",
      confidence: 0.92,
      scores: makeScores("wood", 0.92),
      provider: "wasm",
      inferenceMs: 35,
    },
    {
      photoIndex: 1,
      photoLabel: "Foto 2",
      status: "error",
      code: "invalid_image",
    },
  ]);
  assert.equal(partialErr.status, "needs_review");
  assert.equal(partialErr.consistency, "partial_error");
  assert.equal(assessClassification(partialErr).reason, "partial_photo_error");

  // 4. End-to-end admin guardrail: inconsistent gallery cannot be approved before human_review evidence is saved
  const baseMs = Date.UTC(2026, 11, 4, 8, 0, 0);
  const { api } = makeHarness(baseMs);
  await api.auth.signInDemo("seller-1");
  const submitted = await api.materials.createAndSubmit(
    {
      name: "Perca Campur Uji Multi Foto",
      description: "Uji ketidaksesuaian dua foto",
      category: "textile",
      subtype: "katun",
      imageUrls: [
        "data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E",
        "data:image/svg+xml;utf8,%3Csvg%20id='2'%3E%3C/svg%3E",
      ],
      quantity: 5,
      unit: "kg",
      pricePerUnit: 12000,
      minimumOrder: 1,
      city: "Surabaya",
      pickupAddress: "Jl. Industri Surabaya",
      availableHours: "08.00-16.00 WIB",
      generatedAt: baseMs - 2 * HOUR_MS,
      conditionNote: "Kering dan bersih",
      intendedUse: "textile_craft",
      analysis: inconsistent,
      declaredFreeOfProhibitedMaterials: true,
      sellerReport: {
        origin: "Konveksi lokal",
        materialSubtype: "katun",
        moisture: "dry",
        storageConditions: "protected",
        storageDays: 1,
        risks: {
          medical_waste: false,
          sharps: false,
          hazardous_chemical_residue: false,
          unknown_chemical_container: false,
          potential_contamination: false,
          prohibited_material: false,
          other_safety_concern: false,
        },
        observations: {
          visible_stains: "not_observed",
          visible_dirt: "not_observed",
          wet_appearance: "not_observed",
          suspected_mold: "not_observed",
          discoloration: "not_observed",
          visible_decay: "not_observed",
          physical_damage: "not_observed",
        },
      },
      sellerBlacklistChecklist: {
        hazardous_chemical_b3: "absent",
        medical_waste: "absent",
        severe_decay_or_mold: "absent",
        unseparated_sharps_or_hazardous_metal: "absent",
        hazardous_packaging: "absent",
        illegal_goods: "absent",
      },
    },
    "req-multiphoto-inconsistent",
  );
  assert.equal(submitted.imageUrls.length, 2);
  assert.equal(submitted.policyOverlay.status, "needs_review");
  assert(
    submitted.policyOverlay.reviewReasons.some((r) => r.includes("tidak konsisten")),
  );

  await api.auth.signInDemo("admin-1");
  await assert.rejects(
    () => api.admin.approveMaterial({ materialId: submitted.id }),
    (err: unknown) => err instanceof AppServiceError && err.code === "VALIDATION",
  );

  // After admin inspects gallery and saves human_review observation, approval succeeds
  const reviewed = await api.admin.saveReviewEvidence({
    materialId: submitted.id,
    report: submitted.sellerReport!,
    blacklistChecklist: submitted.sellerBlacklistChecklist,
    notes: "Semua 2 foto sudah diperiksa; foto 2 hanya sudut latar belakang plastik pembungkus.",
    expectedVersion: submitted.version,
  });
  assert.equal(reviewed.policyOverlay.status, "eligible");
  const approved = await api.admin.approveMaterial({
    materialId: reviewed.id,
    notes: "Lolos pemeriksaan galeri",
    expectedVersion: reviewed.version,
  });
  assert.equal(approved.status, "published");
});

test("3-tier admin indicator marks B3 red, undetected photo yellow, and clean listing green without false-triggering negations", async () => {
  const makeScores = (
    top: "organic" | "paper" | "plastic" | "textile" | "wood",
    topConf: number,
  ) => {
    const rest = (1 - topConf) / 4;
    return (["organic", "paper", "plastic", "textile", "wood"] as const)
      .map((category) => ({ category, confidence: category === top ? topConf : rest }))
      .sort((a, b) => b.confidence - a.confidence);
  };

  // Negation-aware B3 hazard text check
  assert.equal(
    detectProhibitedHazardSignals({
      name: "Kain Perca Katun",
      description: "Potongan kain bersih bebas B3, tanpa paku, dan tidak berjamur berat.",
    }).length,
    0,
  );
  const b3Hits = detectProhibitedHazardSignals({
    name: "Jeriken Oli Bekas Bengkel",
    description: "Bekas oli dan limbah B3 tiner.",
  });
  assert(b3Hits.some((h) => h.key === "hazardous_chemical_b3"));
  assert(b3Hits.some((h) => h.key === "hazardous_packaging"));

  // Undetected/uncertain photo behind a confident Photo 1 still forces yellow manual review
  const uncertainCombo = aggregatePhotoAnalyses([
    {
      photoIndex: 0,
      photoLabel: "Foto 1 (Utama)",
      status: "completed",
      predictedCategory: "textile",
      confidence: 0.95,
      scores: makeScores("textile", 0.95),
      provider: "wasm",
      inferenceMs: 30,
    },
    {
      photoIndex: 1,
      photoLabel: "Foto 2",
      status: "needs_review",
      predictedCategory: "textile",
      confidence: 0.45,
      scores: makeScores("textile", 0.45),
      provider: "wasm",
      inferenceMs: 30,
    },
  ]);
  assert.equal(uncertainCombo.status, "needs_review");
  assert.equal(uncertainCombo.consistency, "uncertain_photo");
  assert.deepEqual(uncertainCombo.uncertainPhotoIndices, [1]);
  assert.equal(assessClassification(uncertainCombo).reason, "uncertain_photo");

  // End-to-end 3-tier admin verdicts: Red (B3), Yellow (undetected photo), Green (clean)
  const baseMs = Date.UTC(2026, 11, 4, 8, 0, 0);
  const { api } = makeHarness(baseMs);
  await api.auth.signInDemo("admin-1");

  const blockedB3 = await api.admin.getMaterialReview("mat-blocked-1");
  assert(blockedB3 !== null);
  const redVerdict = evaluateAdminSafetyVerdict(blockedB3, baseMs);
  assert.equal(redVerdict.level, "danger");
  assert(redVerdict.badgeLabel.includes("Berbahaya"));

  const cleanPending = await api.admin.getMaterialReview("mat-pending-1");
  assert(cleanPending !== null);
  const greenVerdict = evaluateAdminSafetyVerdict(cleanPending, baseMs);
  assert.equal(greenVerdict.level, "success");
  assert.equal(greenVerdict.badgeLabel, "Aman");

  // Submit listing with B3 text keyword -> automatically red/blocked even if seller ticked clean checklist
  await api.auth.signInDemo("seller-1");
  const b3TextListing = await api.materials.saveDraft({
    name: "Jeriken Bekas Pestisida dan Tiner",
    description: "Sisa bengkel",
    category: "plastic",
    imageUrls: ["data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E"],
    quantity: 3,
    unit: "pcs",
    pricePerUnit: 5000,
    minimumOrder: 1,
    city: "Surabaya",
    pickupAddress: "Jl. Industri",
    availableHours: "08.00-16.00",
    generatedAt: baseMs - HOUR_MS,
    conditionNote: "Bekas bahan kimia",
    declaredFreeOfProhibitedMaterials: false,
  });
  assert.equal(b3TextListing.policyOverlay.status, "blocked");
  assert.equal(evaluateAdminSafetyVerdict(b3TextListing, baseMs).level, "danger");

  // Listing with uncertain photo -> yellow ("Tidak Terdeteksi / Wajib Evaluasi Manual")
  const uncertainListing = await api.materials.createAndSubmit(
    {
      name: "Kain Perca Uji Foto Meragukan",
      description: "Kain bersih bebas B3",
      category: "textile",
      subtype: "katun",
      imageUrls: [
        "data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E",
        "data:image/svg+xml;utf8,%3Csvg%20id='2'%3E%3C/svg%3E",
      ],
      quantity: 4,
      unit: "kg",
      pricePerUnit: 10000,
      minimumOrder: 1,
      city: "Surabaya",
      pickupAddress: "Jl. Industri",
      availableHours: "08.00-16.00",
      generatedAt: baseMs - HOUR_MS,
      conditionNote: "Kering",
      intendedUse: "textile_craft",
      analysis: uncertainCombo,
      declaredFreeOfProhibitedMaterials: true,
      sellerReport: cleanPending.sellerReport,
      sellerBlacklistChecklist: cleanPending.sellerBlacklistChecklist,
    },
    "req-uncertain-yellow",
  );
  const yellowVerdict = evaluateAdminSafetyVerdict(uncertainListing, baseMs);
  assert.equal(yellowVerdict.level, "warning");
  assert(yellowVerdict.badgeLabel.includes("Tidak Terdeteksi"));

  // Seller edits category away from AI autofill -> sellerCorrected=true -> yellow admin re-check -> admin verifies or requests revision
  const aiTextileConfident = aggregatePhotoAnalyses([
    {
      photoIndex: 0,
      photoLabel: "Foto 1 (Utama)",
      status: "completed",
      predictedCategory: "textile",
      confidence: 0.93,
      scores: makeScores("textile", 0.93),
      provider: "wasm",
      inferenceMs: 28,
    },
  ]);
  const editedFromAi = await api.materials.createAndSubmit(
    {
      name: "Potongan Kayu Edit Dari AI",
      description: "Penjual mengoreksi hasil autofill AI",
      category: "wood",
      subtype: "pinus",
      imageUrls: ["data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E"],
      quantity: 5,
      unit: "kg",
      pricePerUnit: 8000,
      minimumOrder: 1,
      city: "Surabaya",
      pickupAddress: "Jl. Industri",
      availableHours: "08.00-16.00",
      generatedAt: baseMs - HOUR_MS,
      conditionNote: "Kering",
      intendedUse: "wood_craft",
      analysis: aiTextileConfident,
      declaredFreeOfProhibitedMaterials: true,
      sellerReport: {
        ...cleanPending.sellerReport,
        chemicalTreatment: false,
      },
      sellerBlacklistChecklist: cleanPending.sellerBlacklistChecklist,
    },
    "req-edited-from-ai",
  );
  assert.equal(editedFromAi.sellerCorrected, true);
  const editedVerdict = evaluateAdminSafetyVerdict(editedFromAi, baseMs);
  assert.equal(editedVerdict.level, "warning");
  assert(editedVerdict.badgeLabel.includes("Diedit dari AI"));

  await api.auth.signInDemo("admin-1");
  await assert.rejects(
    () => api.admin.approveMaterial({ materialId: editedFromAi.id }),
    (err: unknown) => err instanceof AppServiceError && err.code === "VALIDATION",
  );
  const checkedByAdmin = await api.admin.saveReviewEvidence({
    materialId: editedFromAi.id,
    report: editedFromAi.sellerReport!,
    blacklistChecklist: editedFromAi.sellerBlacklistChecklist,
    notes: "Sudah dicek ulang, foto memang potongan kayu pinus.",
    expectedVersion: editedFromAi.version,
  });
  assert.equal(evaluateAdminSafetyVerdict(checkedByAdmin, baseMs).level, "success");
  const publishedAfterRecheck = await api.admin.approveMaterial({
    materialId: checkedByAdmin.id,
    notes: "Lolos cek ulang admin",
    expectedVersion: checkedByAdmin.version,
  });
  assert.equal(publishedAfterRecheck.status, "published");
});

test("buyer-first hierarchy: every seller is a buyer, buyer is not yet seller, and seller activation requires buyer re-login + store details", async () => {
  const { store, api } = makeHarness();

  // 1. Guest cannot activate seller without logging in as buyer first
  await assert.rejects(
    () =>
      api.auth.activateSeller({
        email: "buyer@saber.demo",
        password: "demo1234",
        businessName: "Toko Tanpa Login",
        picName: "Guest",
        businessType: "Konveksi",
        phone: "081234567890",
        city: "Surabaya",
        address: "Jl. Test",
        pickupLocation: "Gudang A",
      }),
    (err: unknown) => err instanceof AppServiceError && err.code === "UNAUTHENTICATED",
  );

  // 2. Sign up new user -> starts strictly as buyer (buyer belum tentu seller)
  const buyer = await api.auth.signUpBuyer({
    name: "Nadia Pembeli",
    email: "nadia@contoh.id",
    phone: "081299887766",
    password: "rahasia123",
  });
  assert.equal(buyer.role, "buyer");
  assert.equal(store.sellerSessionVerifiedForUserId, null);

  await api.profiles.completeBuyerProfile({
    name: "Nadia Pembeli",
    phone: "081299887766",
    buyerType: "perajin",
    city: "Surabaya",
    address: "Jl. Diponegoro No. 5, Surabaya",
    materialInterests: ["textile"],
  });

  // Buyer-only account cannot access seller dashboard yet
  await assert.rejects(
    () => api.seller.getDashboard(),
    (err: unknown) => err instanceof AppServiceError && err.code === "FORBIDDEN",
  );

  // 3. Seller activation rejects mismatched email and wrong password
  await assert.rejects(
    () =>
      api.auth.activateSeller({
        email: "buyer@saber.demo",
        password: "demo1234",
        businessName: "Toko Nadia",
        picName: "Nadia Pembeli",
        businessType: "Konveksi",
        phone: "081299887766",
        city: "Surabaya",
        address: "Jl. Diponegoro No. 5, Surabaya",
        pickupLocation: "Pintu belakang",
      }),
    (err: unknown) => err instanceof AppServiceError && err.code === "FORBIDDEN",
  );

  await assert.rejects(
    () =>
      api.auth.activateSeller({
        email: "nadia@contoh.id",
        password: "salahpassword",
        businessName: "Toko Nadia",
        picName: "Nadia Pembeli",
        businessType: "Konveksi",
        phone: "081299887766",
        city: "Surabaya",
        address: "Jl. Diponegoro No. 5, Surabaya",
        pickupLocation: "Pintu belakang",
      }),
    (err: unknown) => err instanceof AppServiceError && err.code === "UNAUTHENTICATED",
  );

  // 4. Valid buyer re-login + store details submits seller application for admin review (stays buyer until approved)
  const applied = await api.auth.activateSeller({
    email: "nadia@contoh.id",
    password: "rahasia123",
    businessName: "Toko Perca Nadia",
    picName: "Nadia Pembeli",
    businessType: "Konveksi Rumahan",
    phone: "081299887766",
    city: "Surabaya",
    address: "Jl. Diponegoro No. 5, Surabaya",
    pickupLocation: "Pintu pagar hijau",
  });
  assert.equal(applied.role, "buyer");
  assert.equal(applied.sellerApprovalStatus, "pending");
  assert.equal(applied.businessName, "Toko Perca Nadia");
  assert.equal(applied.buyerProfileCompleted, true);
  assert.equal(applied.sellerProfileCompleted, false);
  assert.equal(store.sellerSessionVerifiedForUserId, null);

  // Pending seller still cannot access seller dashboard before admin approves
  await assert.rejects(
    () => api.seller.getDashboard(),
    (err: unknown) => err instanceof AppServiceError && err.code === "FORBIDDEN",
  );

  // Admin reviews & approves Nadia's seller application
  await api.auth.signInAdmin("admin@saber.demo", "demo1234");
  const pendingApps = await api.admin.listSellerApplications("pending");
  assert.ok(pendingApps.items.some((a) => a.userId === applied.id && a.businessName === "Toko Perca Nadia"));
  const approvedApp = await api.admin.approveSellerApplication(
    applied.id,
    "Profil UMKM lengkap dan alamat pickup valid.",
  );
  assert.equal(approvedApp.status, "approved");

  // Nadia signs back in and verifies seller session -> now active seller
  await api.auth.signIn("nadia@contoh.id", "rahasia123");
  const upgraded = await api.auth.verifySellerSession("nadia@contoh.id", "rahasia123");
  assert.equal(upgraded.role, "seller");
  assert.equal(upgraded.sellerApprovalStatus, "approved");
  assert.equal(upgraded.sellerProfileCompleted, true);
  assert.equal(store.sellerSessionVerifiedForUserId, upgraded.id);

  // 5. Seller sudah pasti buyer: upgraded seller can use BOTH seller dashboard AND buyer capabilities
  const sellerDash = await api.seller.getDashboard();
  assert.equal(sellerDash.activeCount, 0);

  const fav = await api.favorites.toggle("mat-textile-1");
  assert.equal(fav.favorited, true);
  assert.equal(await api.favorites.isFavorited("mat-textile-1"), true);

  const cartAfterAdd = await api.cart.addItem("mat-textile-1", 2);
  assert.equal(cartAfterAdd.totalItems, 2);

  // Seller cannot buy their own published material
  await api.auth.signIn("seller@saber.demo", "demo1234");
  assert.equal(store.sellerSessionVerifiedForUserId, null);
  await assert.rejects(
    () => api.cart.addItem("mat-textile-1", 1),
    (err: unknown) => err instanceof AppServiceError && err.code === "FORBIDDEN",
  );

  // 6. Re-verifying existing seller session rejects wrong password and succeeds with right password
  await assert.rejects(
    () => api.auth.verifySellerSession("seller@saber.demo", "wrongpass"),
    (err: unknown) => err instanceof AppServiceError && err.code === "UNAUTHENTICATED",
  );
  const reverified = await api.auth.verifySellerSession("seller@saber.demo", "demo1234");
  assert.equal(reverified.id, "seller-1");
  assert.equal(store.sellerSessionVerifiedForUserId, "seller-1");
});

test("visual B3 screening (ONNX safety-screening-v1 + Gemini Vision) blocks hazardous photos fail-closed and flags unsupported photos yellow", async () => {
  const makeScores = (
    top: "organic" | "paper" | "plastic" | "textile" | "wood",
    topConf: number,
  ) => {
    const rest = (1 - topConf) / 4;
    return (["organic", "paper", "plastic", "textile", "wood"] as const)
      .map((category) => ({ category, confidence: category === top ? topConf : rest }))
      .sort((a, b) => b.confidence - a.confidence);
  };

  // 1. Fail-closed merge: Gemini detects oil/chemical B3 even when ONNX says safe_candidate
  const mergedHazard = mergeVisualSafety(
    {
      verdict: "safe_candidate",
      hazardKeys: [],
      reason: "ONNX menilai kandidat 92%.",
      sources: ["onnx_safety_v1"],
      confidence: 0.92,
    },
    {
      verdict: "hazardous_b3",
      hazardKeys: ["hazardous_packaging", "hazardous_chemical_b3"],
      detectedObject: "Jeriken oli bekas bengkel",
      reason: "Terlihat jeriken bekas oli dan pelumas B3.",
      sources: ["gemini_vision"],
      suggestedCategory: "unknown",
      confidence: 0.96,
    },
  );
  assert.equal(mergedHazard?.verdict, "hazardous_b3");
  assert(mergedHazard?.hazardKeys.includes("hazardous_chemical_b3"));
  assert.deepEqual(mergedHazard?.sources, ["onnx_safety_v1", "gemini_vision"]);

  // 2. Fail-closed merge: ONNX flags medical waste even if Gemini says safe_candidate
  const mergedOnnxHazard = mergeVisualSafety(
    {
      verdict: "hazardous_b3",
      hazardKeys: ["medical_waste"],
      detectedObject: "Indikasi limbah medis",
      reason: "Model skrining visual mendeteksi limbah medis (97%).",
      sources: ["onnx_safety_v1"],
      confidence: 0.97,
    },
    {
      verdict: "safe_candidate",
      hazardKeys: [],
      detectedObject: "Plastik putih",
      reason: "Tampak seperti plastik.",
      sources: ["gemini_vision"],
      suggestedCategory: "plastic",
      confidence: 0.85,
    },
  );
  assert.equal(mergedOnnxHazard?.verdict, "hazardous_b3");
  assert(mergedOnnxHazard?.hazardKeys.includes("medical_waste"));

  // 3. Multi-photo aggregation: 1 clean textile photo + 1 visual B3 photo -> hazardous_photo
  const mixedWithB3 = aggregatePhotoAnalyses([
    {
      photoIndex: 0,
      photoLabel: "Foto 1 (Utama)",
      status: "completed",
      predictedCategory: "plastic",
      confidence: 0.91,
      scores: makeScores("plastic", 0.91),
      provider: "wasm",
      inferenceMs: 25,
      visualSafety: {
        verdict: "safe_candidate",
        hazardKeys: [],
        detectedObject: "Botol plastik bersih",
        reason: "Botol plastik bersih non-kimia.",
        sources: ["onnx_safety_v1", "gemini_vision"],
        suggestedCategory: "plastic",
        confidence: 0.9,
      },
    },
    {
      photoIndex: 1,
      photoLabel: "Foto 2",
      status: "completed",
      predictedCategory: "plastic",
      confidence: 0.89,
      scores: makeScores("plastic", 0.89),
      provider: "wasm",
      inferenceMs: 25,
      visualSafety: mergedHazard,
    },
  ]);
  assert.equal(mixedWithB3.status, "needs_review");
  assert.equal(mixedWithB3.consistency, "hazardous_photo");
  assert.equal(mixedWithB3.visualSafetySummary?.verdict, "hazardous_b3");
  assert.deepEqual(mixedWithB3.visualSafetySummary?.hazardousPhotoIndices, [1]);
  assert.equal(assessClassification(mixedWithB3).reason, "hazardous_photo");

  // 4. End-to-end policy & admin verdict: clean text + visual B3 photo -> blocked (Red) & unapprovable
  const baseMs = Date.UTC(2026, 11, 4, 8, 0, 0);
  const { api } = makeHarness(baseMs);
  await api.auth.signInDemo("admin-1");
  const cleanPending = await api.admin.getMaterialReview("mat-pending-1");
  assert(cleanPending !== null);

  await api.auth.signInDemo("seller-1");
  const submittedB3Photo = await api.materials.createAndSubmit(
    {
      name: "Botol Plastik Bersih",
      description: "Botol plastik bekas minuman",
      category: "plastic",
      subtype: "pet",
      imageUrls: [
        "data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E",
        "data:image/svg+xml;utf8,%3Csvg%20id='b3'%3E%3C/svg%3E",
      ],
      quantity: 5,
      unit: "kg",
      pricePerUnit: 6000,
      minimumOrder: 1,
      city: "Surabaya",
      pickupAddress: "Jl. Industri",
      availableHours: "08.00-16.00",
      generatedAt: baseMs - HOUR_MS,
      conditionNote: "Kering",
      intendedUse: "plastic_cold_craft",
      analysis: mixedWithB3,
      declaredFreeOfProhibitedMaterials: true,
      sellerReport: {
        ...cleanPending.sellerReport,
        previousPlasticUse: "ordinary",
      },
      sellerBlacklistChecklist: cleanPending.sellerBlacklistChecklist,
    },
    "req-visual-b3-blocked",
  );
  assert.equal(submittedB3Photo.policyOverlay.status, "blocked");
  const adminVerdict = evaluateAdminSafetyVerdict(submittedB3Photo, baseMs);
  assert.equal(adminVerdict.level, "danger");
  assert(adminVerdict.reasons.some((r) => r.includes("Jeriken oli bekas bengkel")));

  await api.auth.signInDemo("admin-1");
  await assert.rejects(
    () => api.admin.approveMaterial({ materialId: submittedB3Photo.id }),
    (err: unknown) => err instanceof AppServiceError && err.code === "POLICY_BLOCKED",
  );
});

test("Gemini-only production fallback produces valid normalized scores and preserves B3/unsupported verdicts", () => {
  const scores = buildGeminiFallbackScores("paper", 0.92);
  assert.equal(scores.length, 5);
  assert.equal(scores[0].category, "paper");
  assert.equal(scores[0].confidence, 0.92);
  const sum = scores.reduce((acc, item) => acc + item.confidence, 0);
  assert(Math.abs(sum - 1) <= 1e-4);

  const safeResult = aggregatePhotoAnalyses([
    {
      photoIndex: 0,
      photoLabel: "Foto utama",
      status: "completed",
      predictedCategory: "paper",
      confidence: scores[0].confidence,
      scores,
      provider: "gemini",
      inferenceMs: 650,
      visualSafety: {
        verdict: "safe_candidate",
        hazardKeys: [],
        detectedObject: "Potongan kardus bersih",
        reason: "Kardus bersih layak olah.",
        sources: ["gemini_vision"],
        suggestedCategory: "paper",
        confidence: 0.92,
      },
    },
  ]);
  assert.equal(safeResult.status, "completed");
  assert.equal(safeResult.provider, "gemini");
  assert.equal(assessClassification(safeResult).status, "completed");

  const hazardOnlyResult = aggregatePhotoAnalyses([
    {
      photoIndex: 0,
      photoLabel: "Foto utama",
      status: "error",
      code: "model_unavailable",
      visualSafety: {
        verdict: "hazardous_b3",
        hazardKeys: ["hazardous_chemical_b3"],
        detectedObject: "Baterai bekas",
        reason: "Terindikasi baterai B3.",
        sources: ["gemini_vision"],
        suggestedCategory: "unknown",
        confidence: 0.97,
      },
    },
  ]);
  assert.equal(hazardOnlyResult.consistency, "hazardous_photo");
  assert.equal(hazardOnlyResult.visualSafetySummary?.verdict, "hazardous_b3");
  assert.equal(assessClassification(hazardOnlyResult).reason, "hazardous_photo");
});

test("AI Upcycling chatbot context builder, payload validator, and safety guardrails enforce SABER rules", async () => {
  const { api } = makeHarness();
  await api.auth.signInDemo("buyer-1");

  const textile = await api.materials.getMaterialForBuyerView("mat-textile-1");
  assert(textile !== null);
  const textileSeller = await api.profiles.getPublicSeller(textile.sellerId);
  const textileRec = await api.ai.getRecommendations(textile.id);

  const ctx = buildMaterialChatContext(textile, textileSeller, textileRec);
  assert.equal(ctx.id, textile.id);
  assert.equal(ctx.pricePerUnit, textile.pricePerUnit);
  assert.equal(ctx.quantity, textile.quantity);

  const opening = buildOpeningAssistantMessage(ctx);
  assert.equal(opening.role, "assistant");
  assert(opening.content.includes(textile.name));
  assert.equal(opening.content.includes("\u2014"), false);

  const prompts = buildMaterialStarterPrompts(ctx);
  assert(prompts.length >= 3);

  const prompt = buildUpcyclingSystemPrompt(ctx, { buyerType: "perajin", city: "Surabaya" });
  assert(prompt.includes("<material_data>"));
  assert(prompt.includes(textile.name));
  assert(prompt.includes("Perajin"));

  // Organic material enforces non-food guardrail
  const organic = await api.materials.getMaterialForBuyerView("mat-organic-1");
  assert(organic !== null);
  const organicRec = await api.ai.getRecommendations(organic.id);
  const organicCtx = buildMaterialChatContext(organic, null, organicRec);
  const organicPrompt = buildUpcyclingSystemPrompt(organicCtx);
  assert(organicPrompt.includes("DILARANG menyarankan untuk makanan"));

  // Blocked material enforces fail-closed refusal
  const blocked = await api.materials.getMaterialForBuyerView("mat-blocked-1");
  assert(blocked !== null);
  const blockedRec = await api.ai.getRecommendations(blocked.id);
  const blockedCtx = buildMaterialChatContext(blocked, null, blockedRec);
  assert.equal(blockedCtx.recommendationMode, "blocked");
  const blockedOpening = buildOpeningAssistantMessage(blockedCtx);
  assert(blockedOpening.content.includes("Diblokir"));
  const blockedPrompt = buildUpcyclingSystemPrompt(blockedCtx);
  assert(blockedPrompt.includes("DILARANG memberikan ide usaha"));

  // Validator rejects empty/non-user trailing messages and sanitizes em dashes
  const invalidEmpty = validateUpcyclingChatPayload({ material: ctx, messages: [] });
  assert.equal(invalidEmpty.ok, false);
  const invalidAssistantLast = validateUpcyclingChatPayload({
    material: ctx,
    messages: [{ role: "assistant", content: "Halo" }],
  });
  assert.equal(invalidAssistantLast.ok, false);

  const valid = validateUpcyclingChatPayload({
    material: ctx,
    messages: [
      { role: "assistant", content: "Halo" },
      { role: "user", content: "Ide usaha \u2014 modal kecil?" },
    ],
    images: [
      { mimeType: "image/jpeg", data: "AQIDBA==" },
      { mimeType: "image/svg+xml", data: "PHN2Zz4=" },
      { mimeType: "image/png", data: "iVBORw0KGgo=" },
    ],
    stream: true,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.messages[1]?.content.includes("\u2014"), false);
    assert.equal(valid.data.stream, true);
    // SVG is rejected while both valid raster images (JPEG + PNG) are preserved up to MAX_CHAT_IMAGES (2)
    assert.equal(valid.data.images?.length, 2);
    assert.equal(valid.data.images?.[0]?.mimeType, "image/jpeg");
    assert.equal(valid.data.images?.[1]?.mimeType, "image/png");
  }
  const visionPrompt = buildUpcyclingSystemPrompt(ctx, { buyerType: "perajin", city: "Surabaya" }, 1);
  assert(visionPrompt.includes("Tersedia 1 foto asli barang"));
  assert(visionPrompt.includes("Biaya bahan baku nyata"));
  assert.equal(sanitizeNoEmDash("Cepat — praktis"), "Cepat  -  praktis");
});

test("cleanBackendErrorMessage extracts clean Indonesian ConvexError text", () => {
  const raw =
    "[CONVEX M(auth:login)] [Request ID: 1234abcd] Server Error\nUncaught ConvexError: Email atau kata sandi salah.\n    at handler (convex/auth.ts:397)";
  assert.equal(cleanBackendErrorMessage(raw), "Email atau kata sandi salah.");
  assert.equal(
    cleanBackendErrorMessage("Pesan biasa tanpa prefix"),
    "Pesan biasa tanpa prefix",
  );
});

test("guest can browse public catalog & detail without login, while buy, favorite, report, and AI require auth", async () => {
  const { api } = makeHarness();

  // Guest browsing works without signing in
  const catalog = await api.materials.listPublished({ limit: 20 });
  assert(catalog.items.length > 0);
  const first = catalog.items[0];
  const detail = await api.materials.getMaterialForBuyerView(first.id);
  assert(detail !== null);
  assert.equal(detail.id, first.id);
  assert(detail.pickupAddress.includes("setelah pesanan dibuat"));
  const seller = await api.profiles.getPublicSeller(first.sellerId);
  assert(seller !== null);
  const expired = await api.materials.listExpiredPublic({ limit: 10 });
  assert(Array.isArray(expired.items));

  // Guest mutations & AI calls are rejected with UNAUTHENTICATED
  const isUnauth = (err: unknown) =>
    err instanceof AppServiceError && err.code === "UNAUTHENTICATED";
  await assert.rejects(() => api.cart.addItem(first.id, first.minimumOrder), isUnauth);
  await assert.rejects(() => api.favorites.toggle(first.id), isUnauth);
  await assert.rejects(
    () =>
      api.reports.create({
        targetType: "material",
        targetId: first.id,
        targetLabel: first.name,
        reason: "Uji guest",
      }),
    isUnauth,
  );
  await assert.rejects(() => api.ai.getRecommendations(first.id), isUnauth);
  await assert.rejects(() => api.ai.consult(first.id, { kind: "products" }), isUnauth);
  await assert.rejects(
    () => api.ai.estimateBatchEconomics({ yieldUnit: "pcs" }),
    isUnauth,
  );

  // Return-path sanitizer preserves safe buyer routes and rejects open redirects/loops
  assert.equal(sanitizeNextPath("/buyer/marketplace/mat-1"), "/buyer/marketplace/mat-1");
  assert.equal(sanitizeNextPath("/buyer/upcycling/mat-1"), "/buyer/upcycling/mat-1");
  assert.equal(sanitizeNextPath("//evil.example/phish"), null);
  assert.equal(sanitizeNextPath("https://evil.example"), null);
  assert.equal(sanitizeNextPath("/admin/dashboard"), null);
  assert.equal(sanitizeNextPath("/buyer/onboarding"), null);
  assert.equal(
    buildAuthHref("/login", "/buyer/upcycling/mat-1", "ai"),
    "/login?next=%2Fbuyer%2Fupcycling%2Fmat-1&reason=ai",
  );
  assert.equal(buildAuthHref("/login", "//evil.example", "buy"), "/login?reason=buy");
});

test("Figma Hi-Fi static preview data stays non-purchasable and covers all 5 upcycling categories", () => {
  assert.equal(STATIC_PREVIEW_MATERIAL.id, DETAIL_PREVIEW_SLUG);
  assert.equal(STATIC_PREVIEW_MATERIAL.canPurchase, false);
  assert.equal(STATIC_PREVIEW_MATERIAL.imageUrls.length, 3);

  const categories = ["wood", "textile", "plastic", "paper", "organic"] as const;
  for (const cat of categories) {
    const preset = UPCYCLING_CATEGORY_PRESETS[cat];
    assert.equal(preset.category, cat);
    assert.equal(preset.ideas.length, 3);
    for (const idea of preset.ideas) {
      assert.equal(idea.steps.length, 4);
      assert(idea.tools.length >= 3);
      assert(idea.image.startsWith("/images/"));
    }
  }
});

test("buyer review flow and single-item cart checkout work end-to-end", async () => {
  const { api } = makeHarness();
  await api.auth.signInDemo("buyer-1");

  // Single-item checkout draft selection from multi-item seller cart group
  await api.cart.addItem("mat-textile-1", 2);
  await api.cart.addItem("mat-organic-1", 2);
  const singleDraft = await api.checkout.createDraft("seller-1", "mat-textile-1");
  assert.equal(singleDraft.items.length, 1);
  assert.equal(singleDraft.items[0].materialId, "mat-textile-1");

  // Completed fixture order can be reviewed once and updates listing/seller review summaries
  const orders = await api.orders.listBuyer("completed");
  assert(orders.items.length > 0);
  const completedOrder = orders.items[0];
  const listingId = completedOrder.items[0].materialId;

  const created = await api.reviews.create({
    orderId: completedOrder.id,
    rating: 5,
    comment: "Material bersih sesuai deskripsi dan cepat diambil.",
  });
  assert.equal(created.rating, 5);
  assert.equal(created.verifiedPurchase, true);

  await assert.rejects(
    () =>
      api.reviews.create({
        orderId: completedOrder.id,
        rating: 4,
        comment: "Ulasan duplikat harus ditolak.",
      }),
    (err: unknown) => err instanceof AppServiceError && err.code === "CONFLICT",
  );

  const summary = await api.reviews.listByListing(listingId);
  assert.equal(summary.reviewCount, 1);
  assert.equal(summary.averageRating, 5);
  assert.equal(summary.items[0].comment, created.comment);

  const pubSeller = await api.profiles.getPublicSeller(completedOrder.sellerId);
  assert(pubSeller !== null);
  assert.equal(pubSeller.reviewCount, 1);
  assert.equal(pubSeller.averageRating, 5);
});
