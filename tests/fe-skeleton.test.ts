import assert from "node:assert/strict";
import { test } from "node:test";
import { createMockApi } from "../src/lib/api/mock-adapter";
import { createRealApi } from "../src/lib/api/real-adapter";
import { createInitialMockStore } from "../src/mocks/store";
import { AppServiceError } from "../src/types/domain";

function makeHarness(startMs = Date.UTC(2026, 11, 4, 8, 0, 0)) {
  let clock = startMs;
  const store = createInitialMockStore();
  const api = createMockApi({ store, now: () => ++clock });
  return { store, api, advance: (ms: number) => { clock += ms; } };
}

test("auth respects backend roles, buyer onboarding, admin separation, and suspended rejection", async () => {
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

  // Public buyer registration always provisions buyer with profileCompleted=false
  const registered = await api.auth.signUpBuyer({
    name: "Pembeli Baru",
    email: "baru@example.id",
    phone: "081234500000",
    password: "password123",
  });
  assert.equal(registered.role, "buyer");
  assert.equal(registered.profileCompleted, false);

  const onboarded = await api.profiles.completeBuyerProfile({
    name: "Pembeli Baru",
    phone: "081234500000",
    buyerType: "perajin",
    city: "Semarang",
    address: "Jl. Pemuda No. 1",
    materialInterests: ["textile"],
  });
  assert.equal(onboarded.profileCompleted, true);
  assert.equal(onboarded.city, "Semarang");
});

test("real mode fails closed for unconfigured auth and backend mutations", async () => {
  const real = createRealApi();
  assert.equal(await real.auth.me(), null);
  await assert.rejects(() => real.auth.signInDemo("seller-1"), (err: unknown) =>
    err instanceof AppServiceError && err.code === "FORBIDDEN",
  );
  await assert.rejects(() => real.auth.signIn("seller@sisajadi.demo", "demo1234"), (err: unknown) =>
    err instanceof AppServiceError && err.code === "UNAUTHENTICATED",
  );
  await assert.rejects(() => real.cart.getMine(), (err: unknown) =>
    err instanceof AppServiceError && err.code === "UNAVAILABLE",
  );
});

test("seller submission, OOD unknown category, idempotency, and admin guardrail moderation", async () => {
  const { api } = makeHarness();
  await api.auth.signInDemo("seller-1");

  // Save draft then submit with idempotency
  const draft = await api.materials.saveDraft({
    name: "Botol Kaca Uji",
    description: "Botol kaca bening sisa sirup",
    category: "unknown",
    subtype: "kaca",
    imageUrls: ["data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E"],
    quantity: 10,
    unit: "pcs",
    pricePerUnit: 1500,
    minimumOrder: 2,
    city: "Semarang",
    pickupAddress: "Genuk, Semarang",
    availableHours: "08.00-16.00",
    deliveryMethods: ["pickup"],
    expiresAt: Date.UTC(2026, 11, 20, 0, 0, 0),
    conditionNote: "Utuh bersih",
    analysis: {
      status: "completed",
      modelVersion: "material-classifier-phase210-v1",
      predictedCategory: "plastic",
      confidence: 0.99,
      scores: [
        { category: "plastic", confidence: 0.99 },
        { category: "organic", confidence: 0.01 },
        { category: "textile", confidence: 0 },
        { category: "wood", confidence: 0 },
      ],
      provider: "wasm",
      inferenceMs: 25,
      analyzedAt: Date.UTC(2026, 11, 4, 8, 0, 0),
    },
    sellerReport: {
      origin: "Sisa minuman UMKM",
      moisture: "dry",
      storageConditions: "protected",
      storageDays: 2,
      risks: {
        medical_waste: false,
        sharps: false,
        hazardous_chemical_residue: false,
        unknown_chemical_container: false,
        potential_contamination: false,
        prohibited_material: false,
        other_safety_concern: false,
      },
    },
  });
  assert.equal(draft.status, "draft");

  const reqId = "11111111-1111-4111-8111-111111111111";
  const sub1 = await api.materials.submitForReview(draft.id, reqId);
  const sub2 = await api.materials.submitForReview(draft.id, reqId);
  assert.equal(sub1.id, sub2.id);
  assert.equal(sub1.status, "pending_review");

  // Admin cannot publish blocked or needs_review listings
  await api.auth.signInDemo("admin-1");
  await assert.rejects(
    () => api.admin.approveMaterial({ materialId: "mat-blocked-1" }),
    (err: unknown) => err instanceof AppServiceError && err.code === "POLICY_BLOCKED",
  );
  await assert.rejects(
    () => api.admin.approveMaterial({ materialId: "mat-pending-incomplete" }),
    (err: unknown) => err instanceof AppServiceError && err.code === "VALIDATION",
  );

  // Admin approves clean pending denim listing and it appears in marketplace
  const before = await api.materials.listPublished({ limit: 50 });
  assert.equal(before.items.some((m) => m.id === "mat-pending-1"), false);

  const approved = await api.admin.approveMaterial({
    materialId: "mat-pending-1",
    notes: "Lolos pemeriksaan demo",
  });
  assert.equal(approved.status, "published");

  const after = await api.materials.listPublished({ limit: 50 });
  assert.equal(after.items.some((m) => m.id === "mat-pending-1"), true);

  // Audit log recorded
  const logs = await api.admin.listAuditLogs("mat-pending-1");
  assert(logs.items.some((entry) => entry.action === "APPROVE_DEMO_LISTING"));
});

test("buyer marketplace eligibility, upcycling modes, cart, checkout, and order lifecycle", async () => {
  const { api } = makeHarness();
  await api.auth.signInDemo("buyer-1");

  const published = await api.materials.listPublished({ limit: 50 });
  assert.equal(published.items.some((m) => m.id === "mat-expired-1"), false);
  assert.equal(published.items.some((m) => m.id === "mat-soldout-1"), false);
  assert.equal(published.items.some((m) => m.id === "mat-blocked-1"), false);

  // Expired and sold-out listings cannot be added to cart
  await assert.rejects(() => api.cart.addItem("mat-expired-1", 1), (err: unknown) =>
    err instanceof AppServiceError && err.code === "EXPIRED",
  );
  await assert.rejects(() => api.cart.addItem("mat-soldout-1", 1), (err: unknown) =>
    err instanceof AppServiceError && err.code === "EXPIRED",
  );

  // Upcycling modes match Phase 9 rules
  const blockedRec = await api.ai.getRecommendations("mat-blocked-1");
  assert.equal(blockedRec.recommendationMode, "blocked");
  assert.equal(blockedRec.recommendations.length, 0);

  const incompleteRec = await api.ai.getRecommendations("mat-pending-incomplete");
  assert.equal(incompleteRec.recommendationMode, "review_only");

  const ordinaryRec = await api.ai.getRecommendations("mat-textile-1", {
    intendedUse: "textile_craft",
    skill: "beginner",
    tools: ["gunting kain"],
    confirmedRecipeIds: ["fabric-ties"],
  });
  assert.equal(ordinaryRec.recommendationMode, "ordinary");
  assert(ordinaryRec.recommendations.some((r) => r.id === "fabric-ties" && r.eligibility === "eligible"));

  // Economic estimator rejects missing assumptions honestly with null
  const partialEst = await api.ai.estimateBatchEconomics({
    yieldUnit: "pcs",
    materialPriceIdr: { min: 10_000, max: 10_000, source: "user", basis: "Simulasi" },
  });
  assert.equal(partialEst.cost, null);
  assert.equal(partialEst.grossSurplus, null);

  // Cart -> Checkout -> Order -> Simulate Payment -> Seller Fulfillment -> Buyer Confirm
  await api.cart.addItem("mat-wood-1", 4);
  const draft = await api.checkout.createDraft("seller-1");
  const deliveryOpts = await api.checkout.getDeliveryOptions(draft.id, "Jakarta");
  const courierJakarta = deliveryOpts.find((o) => o.method === "local_courier");
  assert.equal(courierJakarta?.allowed, false);

  const created = await api.orders.create({
    checkoutId: draft.id,
    deliveryMethod: "local_courier",
    deliveryAddress: "Jl. Pandanaran II No. 45, Semarang",
    paymentMethodId: "demo_va",
    requestId: "22222222-2222-4222-8222-222222222222",
  });
  assert.equal(created.status, "pending_payment");
  assert.equal(created.paymentStatus, "pending");

  const paid = await api.orders.simulatePayment(created.id);
  assert.equal(paid.status, "paid");
  assert.equal(paid.paymentStatus, "paid");

  await api.auth.signInDemo("seller-1");
  await api.orders.accept(created.id);
  await api.orders.markPreparing(created.id);
  await api.orders.markReady(created.id);
  await api.orders.markHandedOver(created.id);

  await api.auth.signInDemo("buyer-1");
  const completed = await api.orders.confirmReceived(created.id);
  assert.equal(completed.status, "completed");
});
