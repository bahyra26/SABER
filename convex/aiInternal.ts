import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import {
  aiClassifierResult,
  clientOnnxAnalysis,
  upcyclingCache,
  userRole,
} from "./lib/validators";
import { HOUR_MS, evaluateListingSafety } from "./lib/rules";
import { requireRole, requireVerifiedEmail, resolveSession } from "./lib/security";

const AI_RATE_LIMIT_PER_HOUR = 15;

export const resolveUserAndRateLimit = internalMutation({
  args: {
    sessionToken: v.string(),
    listingId: v.optional(v.id("listings")),
  },
  handler: async (ctx, args) => {
    const { user } = await requireRole(ctx, args.sessionToken, ["seller", "admin"]);
    requireVerifiedEmail(user);

    if (args.listingId) {
      const listing = await ctx.db.get("listings", args.listingId);
      if (!listing || (listing.sellerId !== user._id && user.role !== "admin")) {
        throw new ConvexError("Bahan tidak ditemukan atau Anda tidak memiliki izin.");
      }
    }

    const now = Date.now();
    const windowStart = Math.floor(now / HOUR_MS) * HOUR_MS;

    const existing = await ctx.db
      .query("aiUsage")
      .withIndex("by_user_window", (q) =>
        q.eq("userId", user._id).eq("windowStart", windowStart),
      )
      .unique();

    const currentCount = existing?.count ?? 0;
    if (currentCount >= AI_RATE_LIMIT_PER_HOUR && user.role !== "admin") {
      throw new ConvexError(
        `Batas analisis AI (${AI_RATE_LIMIT_PER_HOUR}x/jam) tercapai. Silakan lanjutkan dengan input manual.`,
      );
    }

    if (existing) {
      await ctx.db.patch("aiUsage", existing._id, { count: currentCount + 1 });
    } else {
      await ctx.db.insert("aiUsage", {
        userId: user._id,
        windowStart,
        count: 1,
      });
    }

    return {
      userId: user._id,
      role: user.role,
      remaining: Math.max(0, AI_RATE_LIMIT_PER_HOUR - currentCount - 1),
    };
  },
});

export const getStorageUrls = internalQuery({
  args: {
    photoIds: v.array(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const urls = await Promise.all(
      args.photoIds.slice(0, 4).map((id) => ctx.storage.getUrl(id)),
    );
    return urls.filter((u): u is string => Boolean(u));
  },
});

export const getListingForAi = internalQuery({
  args: {
    listingId: v.id("listings"),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) return null;

    const session = args.sessionToken
      ? await resolveSession(ctx, args.sessionToken)
      : null;

    return {
      listing,
      viewerId: session?.user._id ?? null,
      viewerRole: session?.user.role ?? null,
    };
  },
});

export const saveAiResultOnListing = internalMutation({
  args: {
    listingId: v.id("listings"),
    actorUserId: v.id("users"),
    actorRole: userRole,
    aiStatus: v.union(
      v.literal("selesai"),
      v.literal("tertunda"),
      v.literal("dilewati"),
    ),
    aiResult: v.optional(aiClassifierResult),
    clientOnnxAnalysis: v.optional(clientOnnxAnalysis),
  },
  handler: async (ctx, args) => {
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    if (listing.sellerId !== args.actorUserId && args.actorRole !== "admin") {
      throw new ConvexError("Anda tidak memiliki izin mengubah analisis bahan ini.");
    }

    const safety = evaluateListingSafety({
      category: listing.category,
      condition: listing.condition,
      cleanliness: listing.cleanliness,
      generatedAt: listing.generatedAt,
      declaredFreeOfProhibited: listing.declaredFreeOfProhibited,
      blacklistChecklist: listing.blacklistChecklist,
      aiResult: args.aiResult ?? listing.aiResult ?? null,
      clientOnnxAnalysis: args.clientOnnxAnalysis ?? listing.clientOnnxAnalysis,
    });

    await ctx.db.patch("listings", listing._id, {
      aiStatus: args.aiStatus,
      aiResult: args.aiResult ?? listing.aiResult,
      clientOnnxAnalysis: args.clientOnnxAnalysis ?? listing.clientOnnxAnalysis,
      safetyDecision: safety.decision,
      flags: safety.flags,
      updatedAt: Date.now(),
    });
  },
});

export const saveUpcyclingCache = internalMutation({
  args: {
    listingId: v.id("listings"),
    upcycling: upcyclingCache,
  },
  handler: async (ctx, args) => {
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) return;
    await ctx.db.patch("listings", listing._id, {
      upcycling: args.upcycling,
      updatedAt: Date.now(),
    });
  },
});
