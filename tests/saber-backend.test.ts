import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CATEGORY_RULES,
  HOUR_MS,
  buildRuleBasedUpcyclingIdeas,
  canTransitionListing,
  canTransitionOrder,
  computeDeliveryOptions,
  evaluateListingSafety,
  isSameCity,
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
