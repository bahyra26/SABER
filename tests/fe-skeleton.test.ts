import assert from "node:assert/strict";
import { test } from "node:test";
import { createMockApi } from "../src/lib/api/mock-adapter";
import { createRealApi } from "../src/lib/api/real-adapter";
import { MOCK_REVISED_POLICY_CONFIG } from "../src/lib/policy/mock-revised-policy";
import { createInitialMockStore } from "../src/mocks/store";
import { AppServiceError } from "../src/types/domain";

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

  await assert.rejects(() => api.auth.signIn("buyer@sisajadi.demo", "wrongpass"), (err: unknown) =>
    err instanceof AppServiceError && err.code === "UNAUTHENTICATED",
  );
  await assert.rejects(() => api.auth.signIn("suspended@sisajadi.demo", "demo1234"), (err: unknown) =>
    err instanceof AppServiceError && err.code === "FORBIDDEN",
  );

  // UI hint cannot elevate a buyer to seller
  const buyer = await api.auth.signIn("buyer@sisajadi.demo", "demo1234", "seller");
  assert.equal(buyer.role, "buyer");
  assert.equal(buyer.profileCompleted, true);

  // Admin login rejects non-admin accounts
  await assert.rejects(() => api.auth.signInAdmin("seller@sisajadi.demo", "demo1234"), (err: unknown) =>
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
