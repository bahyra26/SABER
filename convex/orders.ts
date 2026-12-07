import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { deliveryMethod, orderStatus } from "./lib/validators";
import {
  AUTO_COMPLETE_READY_MS,
  PAYMENT_TIMEOUT_MS,
  canTransitionOrder,
  computeDeliveryOptions,
  shouldRevealSellerContact,
} from "./lib/rules";
import {
  cleanOptionalText,
  cleanRequiredText,
  requireAuth,
  requireRole,
} from "./lib/security";

function buildOrderCode(now: number): string {
  const datePart = new Date(now).toISOString().slice(2, 10).replace(/-/g, "");
  const randPart = Math.floor(1000 + Math.random() * 9000);
  return `SBR-${datePart}-${randPart}`;
}

async function restoreStockForOrder(ctx: MutationCtx, order: Doc<"orders">) {
  const listing = await ctx.db.get("listings", order.listingId);
  if (!listing) return;

  const now = Date.now();
  const nextStock = listing.stock + order.qty;
  const notExpired = !listing.expiresAt || listing.expiresAt > now;
  const nextStatus =
    listing.status === "habis" && notExpired ? "terbit" : listing.status;

  await ctx.db.patch("listings", listing._id, {
    stock: nextStock,
    status: nextStatus,
    updatedAt: now,
  });
}

async function enrichOrder(
  ctx: QueryCtx,
  order: Doc<"orders">,
  viewerRole: Doc<"users">["role"],
) {
  const [listing, buyer, seller, sellerProfile] = await Promise.all([
    ctx.db.get("listings", order.listingId),
    ctx.db.get("users", order.buyerId),
    ctx.db.get("users", order.sellerId),
    ctx.db
      .query("sellerProfiles")
      .withIndex("by_user", (q) => q.eq("userId", order.sellerId))
      .unique(),
  ]);

  const revealContact =
    viewerRole === "seller" ||
    viewerRole === "admin" ||
    shouldRevealSellerContact(order.status);

  const photoUrl = listing?.photoIds[0]
    ? await ctx.storage.getUrl(listing.photoIds[0])
    : listing?.photoUrls?.[0] ?? null;

  return {
    ...order,
    photoUrl,
    buyerInfo: {
      name: buyer?.name ?? "Pembeli SABER",
      city: order.buyerCity,
      province: order.buyerProvince,
      whatsapp: revealContact ? buyer?.whatsapp ?? null : null,
    },
    sellerInfo: {
      businessName: sellerProfile?.businessName ?? seller?.name ?? "UMKM SABER",
      city: order.sellerCitySnapshot,
      province: order.sellerProvinceSnapshot,
      operationalHours: sellerProfile?.operationalHours ?? "Sesuai konfirmasi penjual",
      pickupAddress: revealContact
        ? listing?.pickupAddress ?? sellerProfile?.pickupAddress ?? null
        : null,
      whatsapp: revealContact ? seller?.whatsapp ?? null : null,
    },
    contactUnlocked: revealContact,
    paymentLabel: "MODE DEMO: simulasi pembayaran tanpa transfer uang sungguhan",
  };
}

export const previewCheckout = query({
  args: {
    listingId: v.id("listings"),
    qty: v.number(),
    buyerCity: v.optional(v.string()),
    buyerProvince: v.optional(v.string()),
    selectedMethod: v.optional(deliveryMethod),
  },
  handler: async (ctx, args) => {
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    const now = Date.now();
    if (
      listing.status !== "terbit" ||
      listing.stock <= 0 ||
      (listing.expiresAt !== undefined && listing.expiresAt <= now)
    ) {
      throw new ConvexError("Bahan sudah tidak tersedia atau masa tayangnya habis.");
    }
    if (!Number.isFinite(args.qty) || args.qty < listing.minOrder || args.qty > listing.stock) {
      throw new ConvexError(
        `Jumlah pesanan harus antara ${listing.minOrder} hingga ${listing.stock} ${listing.unit}.`,
      );
    }

    const deliveryOptions = computeDeliveryOptions({
      category: listing.category,
      allowedMethods: listing.deliveryMethods,
      sellerCity: listing.city,
      sellerProvince: listing.province,
      buyerCity: args.buyerCity,
      buyerProvince: args.buyerProvince,
      qty: args.qty,
      unit: listing.unit,
      localShippingFeeIdr: listing.localShippingFeeIdr,
      intercityShippingFeeIdr: listing.intercityShippingFeeIdr,
    });

    const chosen =
      deliveryOptions.find(
        (opt) => opt.method === args.selectedMethod && opt.available,
      ) ?? deliveryOptions.find((opt) => opt.available);

    const subtotal = Math.round(args.qty * listing.pricePerUnit);
    const shippingFee = chosen?.feeIdr ?? 0;

    return {
      listingId: listing._id,
      title: listing.title,
      category: listing.category,
      unit: listing.unit,
      stock: listing.stock,
      minOrder: listing.minOrder,
      qty: args.qty,
      unitPrice: listing.pricePerUnit,
      subtotal,
      shippingFee,
      total: subtotal + shippingFee,
      selectedMethod: chosen?.method ?? null,
      deliveryOptions,
      paymentMode: "demo" as const,
      paymentNotice:
        "Mode Demo: pembayaran disimulasikan tanpa memotong saldo atau meminta nomor kartu/rekening.",
    };
  },
});

export const createOrder = mutation({
  args: {
    sessionToken: v.string(),
    requestId: v.string(),
    listingId: v.id("listings"),
    qty: v.number(),
    deliveryMethod: deliveryMethod,
    buyerProvince: v.string(),
    buyerCity: v.string(),
    shippingAddress: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireRole(ctx, args.sessionToken, ["buyer", "seller", "admin"]);
    const requestId = cleanRequiredText(args.requestId, "Request ID", 80);

    // Idempotency check so double-click never double-deducts stock
    const existing = await ctx.db
      .query("orders")
      .withIndex("by_buyer_request", (q) =>
        q.eq("buyerId", user._id).eq("requestId", requestId),
      )
      .unique();
    if (existing) {
      return { orderId: existing._id, orderCode: existing.orderCode, status: existing.status };
    }

    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    if (listing.sellerId === user._id) {
      throw new ConvexError("Anda tidak dapat memesan bahan milik sendiri.");
    }

    const now = Date.now();
    if (listing.status !== "terbit") {
      throw new ConvexError("Bahan tidak berstatus terbit.");
    }
    if (listing.expiresAt !== undefined && listing.expiresAt <= now) {
      await ctx.db.patch("listings", listing._id, {
        status: "kedaluwarsa",
        updatedAt: now,
      });
      throw new ConvexError("Masa tayang bahan ini sudah habis.");
    }
    if (!Number.isFinite(args.qty) || args.qty < listing.minOrder) {
      throw new ConvexError(
        `Jumlah minimal pemesanan adalah ${listing.minOrder} ${listing.unit}.`,
      );
    }
    if (args.qty > listing.stock) {
      throw new ConvexError(
        `Stok tidak mencukupi. Sisa stok saat ini: ${listing.stock} ${listing.unit}.`,
      );
    }

    const buyerProvince = cleanRequiredText(args.buyerProvince, "Provinsi pembeli", 80);
    const buyerCity = cleanRequiredText(args.buyerCity, "Kota/Kabupaten pembeli", 80);

    const options = computeDeliveryOptions({
      category: listing.category,
      allowedMethods: listing.deliveryMethods,
      sellerCity: listing.city,
      sellerProvince: listing.province,
      buyerCity,
      buyerProvince,
      qty: args.qty,
      unit: listing.unit,
      localShippingFeeIdr: listing.localShippingFeeIdr,
      intercityShippingFeeIdr: listing.intercityShippingFeeIdr,
    });

    const chosen = options.find((opt) => opt.method === args.deliveryMethod);
    if (!chosen || !chosen.available) {
      throw new ConvexError(
        chosen?.reason ?? "Metode pengiriman tidak tersedia untuk kategori/lokasi ini.",
      );
    }

    let shippingAddress: string | undefined;
    if (args.deliveryMethod !== "pickup") {
      shippingAddress = cleanRequiredText(
        args.shippingAddress ?? "",
        "Alamat pengiriman",
        280,
      );
    }

    // Atomic transactional stock deduction inside Convex mutation
    const remainingStock = listing.stock - args.qty;
    await ctx.db.patch("listings", listing._id, {
      stock: remainingStock,
      status: remainingStock === 0 ? "habis" : listing.status,
      updatedAt: now,
    });

    const subtotal = Math.round(args.qty * listing.pricePerUnit);
    const shippingFee = chosen.feeIdr;
    const total = subtotal + shippingFee;
    const orderCode = buildOrderCode(now);
    const paymentExpiresAt = now + PAYMENT_TIMEOUT_MS;

    const orderId = await ctx.db.insert("orders", {
      orderCode,
      requestId,
      listingId: listing._id,
      buyerId: user._id,
      sellerId: listing.sellerId,
      listingTitleSnapshot: listing.title,
      categorySnapshot: listing.category,
      unitSnapshot: listing.unit,
      sellerCitySnapshot: listing.city,
      sellerProvinceSnapshot: listing.province,
      qty: args.qty,
      unitPrice: listing.pricePerUnit,
      subtotal,
      shippingFee,
      total,
      deliveryMethod: args.deliveryMethod,
      buyerCity,
      buyerProvince,
      shippingAddress,
      notes: cleanOptionalText(args.notes, 300),
      paymentMode: "demo",
      status: "dibuat",
      paymentExpiresAt,
      createdAt: now,
      isSimulation: listing.isSimulation || Boolean(user.isDemoAccount),
    });

    // Schedule automatic expiry in 30 minutes if unpaid
    await ctx.scheduler.runAfter(
      PAYMENT_TIMEOUT_MS,
      internal.orders.expireUnpaidOrder,
      { orderId },
    );

    return {
      orderId,
      orderCode,
      status: "dibuat" as const,
      subtotal,
      shippingFee,
      total,
      paymentExpiresAt,
      paymentMode: "demo" as const,
    };
  },
});

export const simulatePay = mutation({
  args: {
    sessionToken: v.string(),
    orderId: v.id("orders"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireRole(ctx, args.sessionToken, ["buyer", "seller", "admin"]);
    const order = await ctx.db.get("orders", args.orderId);
    if (!order || (order.buyerId !== user._id && user.role !== "admin")) {
      throw new ConvexError("Pesanan tidak ditemukan.");
    }
    if (order.status === "dibayar") {
      return { orderId: order._id, status: "dibayar" as const, paymentMode: "demo" as const };
    }
    if (!canTransitionOrder(order.status, "dibayar")) {
      throw new ConvexError(`Pesanan berstatus ${order.status} tidak dapat dibayar.`);
    }

    const now = Date.now();
    if (order.paymentExpiresAt <= now) {
      await ctx.db.patch("orders", order._id, {
        status: "kedaluwarsa_bayar",
        cancelledAt: now,
        cancelledBy: "system",
        cancelReason: "Batas waktu pembayaran 30 menit telah berakhir.",
      });
      await restoreStockForOrder(ctx, order);
      throw new ConvexError("Batas waktu pembayaran telah habis. Stok dikembalikan ke katalog.");
    }

    await ctx.db.patch("orders", order._id, {
      status: "dibayar",
      paidAt: now,
    });

    return {
      orderId: order._id,
      status: "dibayar" as const,
      paidAt: now,
      paymentMode: "demo" as const,
      message: "Pembayaran mode demo berhasil. Alamat pickup dan WhatsApp penjual kini terbuka.",
    };
  },
});

export const markPreparing = mutation({
  args: {
    sessionToken: v.string(),
    orderId: v.id("orders"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireRole(ctx, args.sessionToken, ["seller", "admin"]);
    const order = await ctx.db.get("orders", args.orderId);
    if (!order || (order.sellerId !== user._id && user.role !== "admin")) {
      throw new ConvexError("Pesanan tidak ditemukan.");
    }
    if (!canTransitionOrder(order.status, "disiapkan")) {
      throw new ConvexError(`Pesanan berstatus ${order.status} tidak dapat diubah ke disiapkan.`);
    }
    const now = Date.now();
    await ctx.db.patch("orders", order._id, {
      status: "disiapkan",
      preparingAt: now,
    });
    return { orderId: order._id, status: "disiapkan" as const, preparingAt: now };
  },
});

export const markReady = mutation({
  args: {
    sessionToken: v.string(),
    orderId: v.id("orders"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireRole(ctx, args.sessionToken, ["seller", "admin"]);
    const order = await ctx.db.get("orders", args.orderId);
    if (!order || (order.sellerId !== user._id && user.role !== "admin")) {
      throw new ConvexError("Pesanan tidak ditemukan.");
    }
    if (!canTransitionOrder(order.status, "siap")) {
      throw new ConvexError(`Pesanan berstatus ${order.status} tidak dapat ditandai siap.`);
    }
    const now = Date.now();
    await ctx.db.patch("orders", order._id, {
      status: "siap",
      readyAt: now,
    });

    // Auto-complete after 48h if buyer does not respond
    await ctx.scheduler.runAfter(
      AUTO_COMPLETE_READY_MS,
      internal.orders.autoCompleteOrder,
      { orderId: order._id },
    );

    return { orderId: order._id, status: "siap" as const, readyAt: now };
  },
});

export const confirmComplete = mutation({
  args: {
    sessionToken: v.string(),
    orderId: v.id("orders"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireRole(ctx, args.sessionToken, ["buyer", "seller", "admin"]);
    const order = await ctx.db.get("orders", args.orderId);
    if (!order || (order.buyerId !== user._id && user.role !== "admin")) {
      throw new ConvexError("Pesanan tidak ditemukan.");
    }
    if (!canTransitionOrder(order.status, "selesai")) {
      throw new ConvexError("Pesanan belum siap untuk dikonfirmasi selesai.");
    }
    const now = Date.now();
    await ctx.db.patch("orders", order._id, {
      status: "selesai",
      completedAt: now,
    });
    return { orderId: order._id, status: "selesai" as const, completedAt: now };
  },
});

export const cancelOrder = mutation({
  args: {
    sessionToken: v.string(),
    orderId: v.id("orders"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const order = await ctx.db.get("orders", args.orderId);
    if (!order) {
      throw new ConvexError("Pesanan tidak ditemukan.");
    }

    const isBuyer = order.buyerId === user._id;
    const isSeller = order.sellerId === user._id;
    const isAdmin = user.role === "admin";
    if (!isBuyer && !isSeller && !isAdmin) {
      throw new ConvexError("Anda tidak berhak membatalkan pesanan ini.");
    }
    if (!canTransitionOrder(order.status, "dibatalkan")) {
      throw new ConvexError(`Pesanan berstatus ${order.status} tidak dapat dibatalkan.`);
    }
    if (isBuyer && order.status === "disiapkan") {
      throw new ConvexError("Pesanan yang sedang disiapkan penjual tidak bisa dibatalkan oleh pembeli.");
    }

    const reason = cleanRequiredText(args.reason, "Alasan pembatalan", 240);
    const now = Date.now();
    await ctx.db.patch("orders", order._id, {
      status: "dibatalkan",
      cancelledAt: now,
      cancelledBy: isAdmin ? "system" : isSeller ? "seller" : "buyer",
      cancelReason: reason,
    });

    await restoreStockForOrder(ctx, order);

    return { orderId: order._id, status: "dibatalkan" as const, cancelledAt: now };
  },
});

export const listBuyerOrders = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(orderStatus),
  },
  handler: async (ctx, args) => {
    const { user } = await requireRole(ctx, args.sessionToken, ["buyer", "seller", "admin"]);
    const rows = await ctx.db
      .query("orders")
      .withIndex("by_buyer", (q) => q.eq("buyerId", user._id))
      .order("desc")
      .collect();

    const filtered = args.status ? rows.filter((o) => o.status === args.status) : rows;
    return await Promise.all(filtered.map((o) => enrichOrder(ctx, o, "buyer")));
  },
});

export const listSellerOrders = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(orderStatus),
  },
  handler: async (ctx, args) => {
    const { user } = await requireRole(ctx, args.sessionToken, ["seller", "admin"]);
    const rows = await ctx.db
      .query("orders")
      .withIndex("by_seller", (q) => q.eq("sellerId", user._id))
      .order("desc")
      .collect();

    const filtered = args.status ? rows.filter((o) => o.status === args.status) : rows;
    return await Promise.all(filtered.map((o) => enrichOrder(ctx, o, "seller")));
  },
});

export const getOrderDetail = query({
  args: {
    sessionToken: v.string(),
    orderId: v.id("orders"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const order = await ctx.db.get("orders", args.orderId);
    if (!order) return null;

    const isBuyer = order.buyerId === user._id;
    const isSeller = order.sellerId === user._id;
    const isAdmin = user.role === "admin";
    if (!isBuyer && !isSeller && !isAdmin) {
      throw new ConvexError("Anda tidak memiliki akses ke pesanan ini.");
    }

    return await enrichOrder(ctx, order, isAdmin ? "admin" : isSeller ? "seller" : "buyer");
  },
});

export const expireUnpaidOrder = internalMutation({
  args: {
    orderId: v.id("orders"),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get("orders", args.orderId);
    if (!order || order.status !== "dibuat") return;
    const now = Date.now();
    if (order.paymentExpiresAt > now) return;

    await ctx.db.patch("orders", order._id, {
      status: "kedaluwarsa_bayar",
      cancelledAt: now,
      cancelledBy: "system",
      cancelReason: "Batas waktu pembayaran 30 menit berakhir otomatis.",
    });
    await restoreStockForOrder(ctx, order);
  },
});

export const autoCompleteOrder = internalMutation({
  args: {
    orderId: v.id("orders"),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get("orders", args.orderId);
    if (!order || order.status !== "siap" || !order.readyAt) return;
    const now = Date.now();
    if (now - order.readyAt < AUTO_COMPLETE_READY_MS) return;

    await ctx.db.patch("orders", order._id, {
      status: "selesai",
      completedAt: now,
    });
  },
});
