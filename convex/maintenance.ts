import { internalMutation } from "./_generated/server";
import { AUTO_COMPLETE_READY_MS, DAY_MS } from "./lib/rules";

export const expireOverdueListings = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const published = await ctx.db
      .query("listings")
      .withIndex("by_status", (q) => q.eq("status", "terbit"))
      .collect();

    let expiredCount = 0;
    for (const listing of published) {
      if (listing.expiresAt !== undefined && listing.expiresAt <= now) {
        await ctx.db.patch("listings", listing._id, {
          status: "kedaluwarsa",
          updatedAt: now,
        });
        expiredCount += 1;
      }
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
      .collect();

    for (const order of unpaid) {
      if (order.paymentExpiresAt <= now) {
        await ctx.db.patch("orders", order._id, {
          status: "kedaluwarsa_bayar",
          cancelledAt: now,
          cancelledBy: "system",
          cancelReason: "Batas waktu pembayaran berakhir otomatis.",
        });
        const listing = await ctx.db.get("listings", order.listingId);
        if (listing) {
          const nextStock = listing.stock + order.qty;
          const notExpired = !listing.expiresAt || listing.expiresAt > now;
          await ctx.db.patch("listings", listing._id, {
            stock: nextStock,
            status: listing.status === "habis" && notExpired ? "terbit" : listing.status,
            updatedAt: now,
          });
        }
        expiredPayments += 1;
      }
    }

    // 2. Auto-complete ready orders older than 48h
    const ready = await ctx.db
      .query("orders")
      .withIndex("by_status", (q) => q.eq("status", "siap"))
      .collect();

    for (const order of ready) {
      if (order.readyAt && now - order.readyAt >= AUTO_COMPLETE_READY_MS) {
        await ctx.db.patch("orders", order._id, {
          status: "selesai",
          completedAt: now,
        });
        autoCompleted += 1;
      }
    }

    return { expiredPayments, autoCompleted, checkedAt: now };
  },
});

export const cleanupExpiredSessions = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - DAY_MS;
    const oldSessions = await ctx.db
      .query("sessions")
      .withIndex("by_expiresAt", (q) => q.lt("expiresAt", cutoff))
      .take(200);

    for (const s of oldSessions) {
      await ctx.db.delete("sessions", s._id);
    }

    const oldVerifications = await ctx.db
      .query("emailVerifications")
      .withIndex("by_expiresAt", (q) => q.lt("expiresAt", cutoff))
      .take(200);
    for (const row of oldVerifications) {
      await ctx.db.delete("emailVerifications", row._id);
    }

    const oldResets = await ctx.db
      .query("passwordResets")
      .withIndex("by_expiresAt", (q) => q.lt("expiresAt", cutoff))
      .take(200);
    for (const row of oldResets) {
      await ctx.db.delete("passwordResets", row._id);
    }

    return {
      deletedSessions: oldSessions.length,
      deletedVerifications: oldVerifications.length,
      deletedPasswordResets: oldResets.length,
    };
  },
});

export const cleanupE2eTestAccounts = internalMutation({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").collect();
    const e2eUsers = users.filter(
      (u) => u.email.startsWith("e2e.saber.") && u.email.endsWith("@example.com"),
    );

    let deletedUsers = 0;
    let deletedOrders = 0;
    let deletedSessions = 0;
    let deletedVerifications = 0;
    const now = Date.now();

    for (const user of e2eUsers) {
      const orders = await ctx.db
        .query("orders")
        .withIndex("by_buyer", (q) => q.eq("buyerId", user._id))
        .collect();
      for (const order of orders) {
        if (!["dibatalkan", "kedaluwarsa_bayar"].includes(order.status)) {
          const listing = await ctx.db.get("listings", order.listingId);
          if (listing) {
            await ctx.db.patch("listings", listing._id, {
              stock: listing.stock + order.qty,
              status: listing.status === "habis" ? "terbit" : listing.status,
              updatedAt: now,
            });
          }
        }
        await ctx.db.delete("orders", order._id);
        deletedOrders += 1;
      }

      const sessions = await ctx.db
        .query("sessions")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect();
      for (const s of sessions) {
        await ctx.db.delete("sessions", s._id);
        deletedSessions += 1;
      }

      const verifs = await ctx.db
        .query("emailVerifications")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect();
      for (const v of verifs) {
        await ctx.db.delete("emailVerifications", v._id);
        deletedVerifications += 1;
      }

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
