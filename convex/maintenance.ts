import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { AUTO_COMPLETE_READY_MS, CATEGORY_RULES, DAY_MS, HOUR_MS } from "./lib/rules";
import { restoreStockForOrder } from "./orders";

const BATCH_SIZE = 100;
const CLEANUP_BATCH_SIZE = 200;

export const expireSingleListing = internalMutation({
  args: {
    listingId: v.id("listings"),
  },
  handler: async (ctx, args) => {
    const listing = await ctx.db.get("listings", args.listingId);
    const now = Date.now();
    if (
      !listing ||
      listing.status !== "terbit" ||
      listing.expiresAt === undefined ||
      listing.expiresAt > now
    ) {
      return { expired: false };
    }
    await ctx.db.patch("listings", listing._id, {
      status: "kedaluwarsa",
      updatedAt: now,
    });
    return { expired: true };
  },
});

export const expireOverdueListings = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const overdue = await ctx.db
      .query("listings")
      .withIndex("by_status_expiresAt", (q) =>
        q.eq("status", "terbit").gt("expiresAt", 0).lte("expiresAt", now),
      )
      .take(BATCH_SIZE);

    let expiredCount = 0;
    for (const listing of overdue) {
      if (listing.status === "terbit" && listing.expiresAt !== undefined && listing.expiresAt <= now) {
        await ctx.db.patch("listings", listing._id, {
          status: "kedaluwarsa",
          updatedAt: now,
        });
        expiredCount += 1;
      }
    }

    if (overdue.length === BATCH_SIZE && expiredCount > 0) {
      await ctx.scheduler.runAfter(0, internal.maintenance.expireOverdueListings, {});
    }

    return { expiredCount, checkedAt: now };
  },
});

export const sweepOverdueOrders = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    let expiredPayments = 0;
    let autoCompleted = 0;

    // 1. Catch any unpaid orders past 30-minute deadline and restore stock
    const unpaid = await ctx.db
      .query("orders")
      .withIndex("by_status", (q) => q.eq("status", "dibuat"))
      .take(BATCH_SIZE);

    for (const order of unpaid) {
      if (order.paymentExpiresAt <= now) {
        await ctx.db.patch("orders", order._id, {
          status: "kedaluwarsa_bayar",
          cancelledAt: now,
          cancelledBy: "system",
          cancelReason: "Batas waktu pembayaran berakhir otomatis.",
        });
        await restoreStockForOrder(ctx, order);
        expiredPayments += 1;
      }
    }

    // 2. Auto-complete ready orders older than 48h
    const ready = await ctx.db
      .query("orders")
      .withIndex("by_status", (q) => q.eq("status", "siap"))
      .take(BATCH_SIZE);

    for (const order of ready) {
      if (order.readyAt && now - order.readyAt >= AUTO_COMPLETE_READY_MS) {
        await ctx.db.patch("orders", order._id, {
          status: "selesai",
          completedAt: now,
        });
        autoCompleted += 1;
      }
    }

    if (
      (unpaid.length === BATCH_SIZE && expiredPayments > 0) ||
      (ready.length === BATCH_SIZE && autoCompleted > 0)
    ) {
      await ctx.scheduler.runAfter(0, internal.maintenance.sweepOverdueOrders, {});
    }

    return { expiredPayments, autoCompleted, checkedAt: now };
  },
});

export const cleanupExpiredSessions = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - DAY_MS;
    const [oldSessions, oldVerifications, oldResets, oldAiUsage, oldRateLimits] = await Promise.all([
      ctx.db
        .query("sessions")
        .withIndex("by_expiresAt", (q) => q.lt("expiresAt", cutoff))
        .take(CLEANUP_BATCH_SIZE),
      ctx.db
        .query("emailVerifications")
        .withIndex("by_expiresAt", (q) => q.lt("expiresAt", cutoff))
        .take(CLEANUP_BATCH_SIZE),
      ctx.db
        .query("passwordResets")
        .withIndex("by_expiresAt", (q) => q.lt("expiresAt", cutoff))
        .take(CLEANUP_BATCH_SIZE),
      ctx.db
        .query("aiUsage")
        .withIndex("by_windowStart", (q) => q.lt("windowStart", cutoff))
        .take(CLEANUP_BATCH_SIZE),
      ctx.db
        .query("rateLimits")
        .withIndex("by_windowStart", (q) => q.lt("windowStart", cutoff))
        .take(CLEANUP_BATCH_SIZE),
    ]);

    for (const s of oldSessions) {
      await ctx.db.delete("sessions", s._id);
    }
    for (const row of oldVerifications) {
      await ctx.db.delete("emailVerifications", row._id);
    }
    for (const row of oldResets) {
      await ctx.db.delete("passwordResets", row._id);
    }
    for (const row of oldAiUsage) {
      await ctx.db.delete("aiUsage", row._id);
    }
    for (const row of oldRateLimits) {
      await ctx.db.delete("rateLimits", row._id);
    }

    if (
      oldSessions.length === CLEANUP_BATCH_SIZE ||
      oldVerifications.length === CLEANUP_BATCH_SIZE ||
      oldResets.length === CLEANUP_BATCH_SIZE ||
      oldAiUsage.length === CLEANUP_BATCH_SIZE ||
      oldRateLimits.length === CLEANUP_BATCH_SIZE
    ) {
      await ctx.scheduler.runAfter(0, internal.maintenance.cleanupExpiredSessions, {});
    }

    return {
      deletedSessions: oldSessions.length,
      deletedVerifications: oldVerifications.length,
      deletedPasswordResets: oldResets.length,
      deletedAiUsage: oldAiUsage.length,
      deletedRateLimits: oldRateLimits.length,
    };
  },
});

export const cleanupE2eTestAccounts = internalMutation({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").take(500);
    const e2eUsers = users.filter(
      (u) => u.email.startsWith("e2e.saber.") && u.email.endsWith("@example.com"),
    );

    let deletedUsers = 0;
    let deletedOrders = 0;
    let deletedSessions = 0;
    let deletedVerifications = 0;

    for (const user of e2eUsers) {
      const [orders, sessions, verifs, resets, favs, reports, usage, profile] =
        await Promise.all([
          ctx.db
            .query("orders")
            .withIndex("by_buyer", (q) => q.eq("buyerId", user._id))
            .take(200),
          ctx.db
            .query("sessions")
            .withIndex("by_user", (q) => q.eq("userId", user._id))
            .take(200),
          ctx.db
            .query("emailVerifications")
            .withIndex("by_user", (q) => q.eq("userId", user._id))
            .take(200),
          ctx.db
            .query("passwordResets")
            .withIndex("by_user", (q) => q.eq("userId", user._id))
            .take(200),
          ctx.db
            .query("favorites")
            .withIndex("by_user", (q) => q.eq("userId", user._id))
            .take(200),
          ctx.db
            .query("reports")
            .withIndex("by_reporter", (q) => q.eq("reporterId", user._id))
            .take(200),
          ctx.db
            .query("aiUsage")
            .withIndex("by_user_window", (q) => q.eq("userId", user._id))
            .take(200),
          ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", user._id))
            .unique(),
        ]);

      for (const order of orders) {
        if (!["selesai", "dibatalkan", "kedaluwarsa_bayar"].includes(order.status)) {
          await restoreStockForOrder(ctx, order);
        }
        await ctx.db.delete("orders", order._id);
        deletedOrders += 1;
      }

      for (const s of sessions) {
        await ctx.db.delete("sessions", s._id);
        deletedSessions += 1;
      }
      for (const row of verifs) {
        await ctx.db.delete("emailVerifications", row._id);
        deletedVerifications += 1;
      }
      for (const row of resets) await ctx.db.delete("passwordResets", row._id);
      for (const row of favs) await ctx.db.delete("favorites", row._id);
      for (const row of reports) await ctx.db.delete("reports", row._id);
      for (const row of usage) await ctx.db.delete("aiUsage", row._id);
      if (profile) await ctx.db.delete("sellerProfiles", profile._id);

      await ctx.db.delete("users", user._id);
      deletedUsers += 1;
    }

    return {
      deletedUsers,
      deletedOrders,
      deletedSessions,
      deletedVerifications,
    };
  },
});

/**
 * Refreshes organic listings (TTL 48h) so perishable catalog items are fresh
 * right before a demo recording or showcase. Never revives safety-blocked or zero-stock items.
 * Run via CLI: `pnpm exec convex run maintenance:refreshOrganicListingsTtl`
 */
export const refreshOrganicListingsTtl = internalMutation({
  args: {
    ttlHours: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const defaultTtl = CATEGORY_RULES.organik.defaultTtlHours; // 48 jam
    const requestedTtl =
      args.ttlHours !== undefined &&
      CATEGORY_RULES.organik.ttlHourOptions.includes(args.ttlHours)
        ? args.ttlHours
        : defaultTtl;

    const [activeOrganic, expiredOrganic] = await Promise.all([
      ctx.db
        .query("listings")
        .withIndex("by_category_status", (q) =>
          q.eq("category", "organik").eq("status", "terbit"),
        )
        .take(500),
      ctx.db
        .query("listings")
        .withIndex("by_category_status", (q) =>
          q.eq("category", "organik").eq("status", "kedaluwarsa"),
        )
        .take(500),
    ]);

    const candidates = [...activeOrganic, ...expiredOrganic];
    let refreshedCount = 0;
    let revivedCount = 0;
    let skippedCount = 0;

    for (const listing of candidates) {
      if (listing.safetyDecision === "diblokir" || listing.stock <= 0) {
        skippedCount += 1;
        continue;
      }
      const ttlHours = requestedTtl;
      const ttlMs = ttlHours * HOUR_MS;
      const expiresAt = now + ttlMs;
      const wasExpired = listing.status === "kedaluwarsa";

      await ctx.db.patch("listings", listing._id, {
        status: "terbit",
        ttlHours,
        generatedAt: now,
        expiresAt,
        publishedAt: listing.publishedAt ?? now,
        updatedAt: now,
      });

      await ctx.scheduler.runAfter(ttlMs, internal.maintenance.expireSingleListing, {
        listingId: listing._id,
      });

      refreshedCount += 1;
      if (wasExpired) revivedCount += 1;
    }

    return {
      refreshedCount,
      revivedCount,
      skippedCount,
      ttlHours: requestedTtl,
      refreshedAt: now,
      nextExpiresAt: now + requestedTtl * HOUR_MS,
    };
  },
});
