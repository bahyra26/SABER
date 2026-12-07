import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { materialFields, sellerCategory } from "./materialFields";
import { materialModelCategories, maxMaterialPhotoBytes, type MaterialCategory } from "../src/lib/materials";
import { recommendUpcycling } from "../src/lib/ai";
import { assessClassification } from "../src/lib/ai/classification-policy";
import { canPublish, listingGuard, listingMaterial, materialReport, policyActive, validateListingEvidence } from "./materialIntelligence";

async function identity(ctx: QueryCtx | MutationCtx) {
  const user = await ctx.auth.getUserIdentity();
  if (!user) throw new ConvexError("Masuk sebagai penjual untuk melanjutkan.");
  return user.tokenIdentifier;
}

async function owned(ctx: QueryCtx | MutationCtx, id: Id<"materials">) {
  const owner = await identity(ctx);
  const material = await ctx.db.get("materials", id);
  if (material?.owner !== owner) throw new ConvexError("Listing tidak ditemukan.");
  return material;
}

async function moderator(ctx: QueryCtx | MutationCtx) {
  const reviewer = await identity(ctx);
  const moderators = process.env.SISAJADI_MODERATOR_TOKEN_IDS?.split(",").map((value) => value.trim()) ?? [];
  if (!moderators.includes(reviewer)) throw new ConvexError("Akses moderator diperlukan.");
  return reviewer;
}

function cleanText(value: string, field: string, limit: number) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > limit) throw new ConvexError(`${field} wajib diisi (maksimum ${limit} karakter).`);
  return trimmed;
}

function validatedAnalysis(analysis: Doc<"materials">["analysis"]) {
  if (!analysis) return undefined;
  const invalid = () => new ConvexError("Metadata analisis AI tidak valid.");
  if (!Number.isSafeInteger(analysis.analyzedAt) || analysis.analyzedAt <= 0) throw invalid();
  if (analysis.status === "error") return analysis;
  const { scores, confidence, inferenceMs, predictedCategory } = analysis;
  const expected: readonly MaterialCategory[] = materialModelCategories[analysis.modelVersion];
  if (scores.length !== expected.length || new Set(scores.map((score) => score.category)).size !== expected.length ||
      scores.some((score) => !expected.includes(score.category)) ||
      scores.some((score) => !Number.isFinite(score.confidence) || score.confidence < 0 || score.confidence > 1) ||
      Math.abs(scores.reduce((sum, score) => sum + score.confidence, 0) - 1) > 1e-4 ||
      scores.find((score) => score.category === predictedCategory)?.confidence !== confidence ||
      scores.some((score) => score.confidence > confidence) ||
      !Number.isFinite(inferenceMs) || inferenceMs < 0 || inferenceMs > 120_000) {
    throw invalid();
  }
  return { ...analysis, status: assessClassification(analysis).status };
}

function photoType(buffer: ArrayBuffer) {
  if (buffer.byteLength < 20 || buffer.byteLength > maxMaterialPhotoBytes) {
    throw new ConvexError("Ukuran foto harus di bawah 5 MiB.");
  }
  const bytes = new DataView(buffer);
  const end = bytes.byteLength;
  if (bytes.getUint16(0) === 0xffd8 && bytes.getUint8(2) === 0xff && bytes.getUint16(end - 2) === 0xffd9) {
    return "image/jpeg";
  }
  if (end >= 45 && bytes.getUint32(0) === 0x89504e47 && bytes.getUint32(4) === 0x0d0a1a0a &&
      bytes.getUint32(8) === 13 && bytes.getUint32(12) === 0x49484452 &&
      bytes.getUint32(end - 12) === 0 && bytes.getUint32(end - 8) === 0x49454e44) {
    return "image/png";
  }
  if (bytes.getUint32(0) === 0x52494646 && bytes.getUint32(4, true) === end - 8 &&
      bytes.getUint32(8) === 0x57454250 && [0x56503820, 0x5650384c, 0x56503858].includes(bytes.getUint32(12))) {
    return "image/webp";
  }
  throw new ConvexError("Isi foto harus berupa JPEG, PNG, atau WebP.");
}

function correction(category: Doc<"materials">["category"], analysis: Doc<"materials">["analysis"]) {
  return analysis && analysis.status !== "error" ? analysis.predictedCategory !== category : undefined;
}

export const viewer = query({
  args: {},
  handler: async (ctx) => ({ signedIn: Boolean(await ctx.auth.getUserIdentity()) }),
});

export const submit = mutation({
  args: { ...materialFields, requestId: v.string(), photo: v.bytes(), sellerReport: v.optional(materialReport) },
  handler: async (ctx, { requestId, photo, sellerReport, ...fields }) => {
    const owner = await identity(ctx);
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw new ConvexError("ID pengiriman tidak valid.");
    const existing = await ctx.db.query("materials").withIndex("by_owner_request",
      (q) => q.eq("owner", owner).eq("requestId", requestId)).unique();
    if (existing) return existing._id;
    const { quantity, price, category } = fields;
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1e9) throw new ConvexError("Jumlah tidak valid.");
    if (!Number.isSafeInteger(price) || price < 0 || price > 1e12) throw new ConvexError("Harga rupiah tidak valid.");
    const analysis = validatedAnalysis(fields.analysis);
    const data = {
      ...fields,
      title: cleanText(fields.title, "Judul", 100),
      description: cleanText(fields.description, "Deskripsi", 2000),
      materialName: cleanText(fields.materialName, "Nama material", 100),
      condition: cleanText(fields.condition, "Kondisi", 240),
      unit: cleanText(fields.unit, "Satuan", 20),
      location: cleanText(fields.location, "Lokasi", 160),
      analysis,
    };
    const createdAt = Date.now();
    const { status: safetyStatus, policyVersion } = validateListingEvidence({ ...data, createdAt, requestId, sellerReport });
    const photoId = await ctx.storage.store(new Blob([photo], { type: photoType(photo) }));
    return await ctx.db.insert("materials", {
      ...data, owner, requestId, photoId, status: "pending_review", createdAt, sellerReport,
      submissionSafety: { status: safetyStatus, policyVersion },
      sellerCorrected: correction(category, analysis),
    });
  },
});

export const updateCategory = mutation({
  args: { id: v.id("materials"), category: sellerCategory },
  handler: async (ctx, { id, category }) => {
    const material = await owned(ctx, id);
    if (material.status !== "pending_review") throw new ConvexError("Kategori hanya bisa diubah saat menunggu peninjauan.");
    if (material.reviewerReport) throw new ConvexError("Kategori terkunci setelah bukti moderator dicatat.");
    await ctx.db.patch("materials", id, {
      category,
      sellerCorrected: correction(category, material.analysis),
    });
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const owner = await identity(ctx);
    const rows = await ctx.db.query("materials").withIndex("by_owner", (q) => q.eq("owner", owner)).order("desc").take(25);
    return rows.map(({ _id, title, category, status, createdAt }) => ({ _id, title, category, status, createdAt }));
  },
});

export const getMine = query({
  args: { id: v.id("materials") },
  handler: async (ctx, { id }) => {
    const material = await owned(ctx, id);
    const { owner, requestId, photoId, reviewedBy, reviewerReport, ...details } = material;
    void owner;
    void requestId;
    void reviewedBy;
    void reviewerReport;
    return { ...details, safety: listingGuard(material), photoUrl: await ctx.storage.getUrl(photoId) };
  },
});

export const recordReview = mutation({
  args: { id: v.id("materials"), report: materialReport },
  handler: async (ctx, { id, report }) => {
    const actor = await moderator(ctx);
    const material = await ctx.db.get("materials", id);
    if (material?.status !== "pending_review") throw new ConvexError("Listing tidak menunggu peninjauan.");
    if (material.reviewerReport) throw new ConvexError("Bukti moderator sudah dicatat. Tolak listing jika perlu pengajuan baru.");
    const reviewerReport = { report, actor, recordedAt: Date.now() };
    const safety = validateListingEvidence({ ...material, reviewerReport });
    await ctx.db.patch("materials", id, { reviewerReport });
    return safety;
  },
});

export const moderate = mutation({
  args: { id: v.id("materials"), decision: v.union(v.literal("approved"), v.literal("rejected")) },
  handler: async (ctx, { id, decision }) => {
    const reviewer = await moderator(ctx);
    const material = await ctx.db.get("materials", id);
    if (!material || (material.status !== "pending_review" && !(material.status === "approved" && decision === "rejected"))) {
      throw new ConvexError("Listing tidak menunggu peninjauan.");
    }
    const guard = listingGuard(material);
    if (decision === "approved") {
      if (guard.status === "blocked") throw new ConvexError("Publikasi diblokir oleh guardrail.");
      if (guard.status === "needs_review") throw new ConvexError("Bukti keselamatan atau identitas material perlu ditinjau.");
      if (!policyActive(process.env.SISAJADI_ACTIVE_SAFETY_POLICY)) throw new ConvexError("Versi kebijakan publikasi belum diaktifkan.");
    }
    await ctx.db.patch("materials", id, { status: decision, reviewedAt: Date.now(), reviewedBy: reviewer,
      approvedSafetyPolicyVersion: decision === "approved" ? guard.policyVersion : undefined });
  },
});

export const listPending = query({
  args: {},
  handler: async (ctx) => {
    await moderator(ctx);
    const rows = await ctx.db.query("materials")
      .withIndex("by_status", (q) => q.eq("status", "pending_review")).take(25);
    return await Promise.all(rows.map(async (row) => ({
      _id: row._id, title: row.title, description: row.description, materialName: row.materialName,
      category: row.category, condition: row.condition, sellerReport: row.sellerReport ?? null,
      reviewerReport: row.reviewerReport?.report ?? null, safety: listingGuard(row), photoUrl: await ctx.storage.getUrl(row.photoId),
    })));
  },
});

export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const version = process.env.SISAJADI_ACTIVE_SAFETY_POLICY;
    if (!policyActive(version)) return [];
    const rows = await ctx.db.query("materials").withIndex("by_status_policy",
      (q) => q.eq("status", "approved").eq("approvedSafetyPolicyVersion", version)).order("desc").take(25);
    return await Promise.all(rows.filter((row) => canPublish(row, version)).map(async ({
      _id, title, description, category, materialName, condition, quantity, unit, price, location, pickup, localDelivery, photoId,
    }) => ({
      _id, title, description, category, materialName, condition, quantity, unit, price, location, pickup, localDelivery,
      photoUrl: await ctx.storage.getUrl(photoId),
    })));
  },
});

export const recommendForListing = query({
  args: {
    id: v.id("materials"), tools: v.optional(v.array(v.string())),
    skill: v.optional(v.union(v.literal("beginner"), v.literal("intermediate"), v.literal("advanced"))),
    intendedUse: v.optional(v.string()), goalRecipeId: v.optional(v.string()),
    availableMinutes: v.optional(v.number()), budgetIdr: v.optional(v.number()),
  },
  handler: async (ctx, { id, ...buyer }) => {
    const row = await ctx.db.get("materials", id);
    if (!row || !canPublish(row, process.env.SISAJADI_ACTIVE_SAFETY_POLICY)) return null;
    if (buyer.tools && buyer.tools.length > 32) throw new ConvexError("Terlalu banyak alat.");
    try {
      return recommendUpcycling({ material: listingMaterial(row), quantity: { value: row.quantity, unit: row.unit }, buyer });
    } catch (failure) {
      if (failure instanceof TypeError) throw new ConvexError(failure.message);
      throw failure;
    }
  },
});
