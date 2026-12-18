import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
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
  HOUR_MS,
  PAYMENT_TIMEOUT_MS,
  canTransitionOrder,
  computeDeliveryOptions,
  isListingPubliclyActive,
  isWeightUnit,
  shouldRevealSellerContact,
} from "./lib/rules";
import {
  cleanOptionalText,
  cleanRequiredText,
  enforceRateLimit,
  isDemoPaymentEnabled,
  requireAuth,
  requireRole,
  requireVerifiedSeller,
} from "./lib/security";
import { validateOptionalCoordinates } from "./lib/geo";

async function buildUniqueOrderCode(ctx: MutationCtx, now: number): Promise<string> {
  // Format date in WIB (UTC+7) so orders placed after midnight WIB use the Indonesian date
  const datePart = new Date(now + 7 * HOUR_MS)
    .toISOString()
    .slice(2, 10)
    .replace(/-/g, "");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    let randPart = "";
    for (const b of bytes) {
      randPart += alphabet[b % alphabet.length];
    }
    const code = `SBR-${datePart}-${randPart}`;
    const exists = await ctx.db
      .query("orders")
      .withIndex("by_orderCode", (q) => q.eq("orderCode", code))
      .unique();
    if (!exists) return code;
  }
  return `SBR-${datePart}-${now.toString(36).slice(-6).toUpperCase()}`;
}

export async function restoreStockForOrder(ctx: MutationCtx, order: Doc<"orders">) {
  const listing = await ctx.db.get("listings", order.listingId);
  if (!listing) return;

  const now = Date.now();
  const rawNextStock = listing.stock + order.qty;
  const nextStock = isWeightUnit(listing.unit)
    ? Math.min(listing.quantity, Number(rawNextStock.toFixed(3)))
    : Math.min(listing.quantity, rawNextStock);
  const notExpired = !listing.expiresAt || listing.expiresAt > now;
  const nextStatus =
    listing.status === "habis" && notExpired ? "terbit" : listing.status;

  await ctx.db.patch("listings", listing._id, {
    stock: nextStock,
    status: nextStatus,
    updatedAt: now,
  });
}

async function enrichOrdersBatch(
  ctx: QueryCtx,
  orders: readonly Doc<"orders">[],
  viewerRole: Doc<"users">["role"],
) {
  if (orders.length === 0) return [];
  const listingIds = Array.from(new Set(orders.map((o) => o.listingId)));
  const userIds = Array.from(
    new Set(orders.flatMap((o) => [o.buyerId, o.sellerId])),
  );
  const sellerIds = Array.from(new Set(orders.map((o) => o.sellerId)));

  const [listings, users, profiles] = await Promise.all([
    Promise.all(listingIds.map((id) => ctx.db.get("listings", id))),
    Promise.all(userIds.map((id) => ctx.db.get("users", id))),
    Promise.all(
      sellerIds.map((id) =>
        ctx.db
          .query("sellerProfiles")
          .withIndex("by_user", (q) => q.eq("userId", id))
          .unique(),
      ),
    ),
  ]);

  const listingMap = new Map<Id<"listings">, Doc<"listings"> | null>();
  listingIds.forEach((id, idx) => listingMap.set(id, listings[idx]));

  const userMap = new Map<Id<"users">, Doc<"users"> | null>();
  userIds.forEach((id, idx) => userMap.set(id, users[idx]));

  const profileMap = new Map<Id<"users">, Doc<"sellerProfiles"> | null>();
  sellerIds.forEach((id, idx) => profileMap.set(id, profiles[idx]));

  const photoUrlMap = new Map<Id<"listings">, string | null>();
  await Promise.all(
    listingIds.map(async (id) => {
      const l = listingMap.get(id);
      const url = l?.photoIds[0]
        ? await ctx.storage.getUrl(l.photoIds[0])
        : (l?.photoUrls?.[0] ?? null);
      photoUrlMap.set(id, url);
    }),
  );

  return orders.map((order) => {
    const listing = listingMap.get(order.listingId) ?? null;
    const buyer = userMap.get(order.buyerId) ?? null;
    const seller = userMap.get(order.sellerId) ?? null;
    const sellerProfile = profileMap.get(order.sellerId) ?? null;

    const revealContact =
      viewerRole === "seller" ||
      viewerRole === "admin" ||
      shouldRevealSellerContact(order.status);

    return {
      ...order,
      photoUrl: photoUrlMap.get(order.listingId) ?? null,
      buyerInfo: {
        name: buyer?.name ?? "Pembeli SABER",
        city: order.buyerCity,
        province: order.buyerProvince,
        whatsapp: revealContact ? (buyer?.whatsapp ?? null) : null,
      },
      sellerInfo: {
        businessName: sellerProfile?.businessName ?? seller?.name ?? "UMKM SABER",
        city: order.sellerCitySnapshot,
        province: order.sellerProvinceSnapshot,
        operationalHours: sellerProfile?.operationalHours ?? "Sesuai konfirmasi penjual",
        pickupAddress: revealContact
          ? (listing?.pickupAddress ?? sellerProfile?.pickupAddress ?? null)
          : null,
        whatsapp: revealContact ? (seller?.whatsapp ?? null) : null,
      },
      contactUnlocked: revealContact,
      paymentLabel: order.paymentMethodLabel
        ? `${order.paymentMethodLabel} (Mode Demo)`
        : "MODE DEMO: simulasi pembayaran tanpa transfer uang sungguhan",
    };
  });
}

export const previewCheckout = query({
  args: {
    listingId: v.id("listings"),
    qty: v.number(),
    buyerCity: v.optional(v.string()),
    buyerProvince: v.optional(v.string()),
    buyerDistrict: v.optional(v.string()),
    buyerLat: v.optional(v.number()),
    buyerLng: v.optional(v.number()),
    selectedMethod: v.optional(deliveryMethod),
    estimatedDistanceKm: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    const now = Date.now();
    if (!isListingPubliclyActive(listing, now)) {
      throw new ConvexError("Bahan sudah tidak tersedia atau masa tayangnya habis.");
    }
    const [seller, sellerProfile] = await Promise.all([
      ctx.db.get("users", listing.sellerId),
      ctx.db
        .query("sellerProfiles")
        .withIndex("by_user", (q) => q.eq("userId", listing.sellerId))
        .unique(),
    ]);
    if (!seller || seller.status !== "active") {
      throw new ConvexError("Toko penjual sedang tidak aktif.");
    }
    if (!Number.isFinite(args.qty) || args.qty < listing.minOrder || args.qty > listing.stock) {
      throw new ConvexError(
        `Jumlah pesanan harus antara ${listing.minOrder} hingga ${listing.stock} ${listing.unit}.`,
      );
    }
    if (!isWeightUnit(listing.unit) && !Number.isInteger(args.qty)) {
      throw new ConvexError(`Jumlah pesanan untuk satuan ${listing.unit} harus bilangan bulat.`);
    }

    const buyerCoords = validateOptionalCoordinates(args.buyerLat, args.buyerLng);
    const sellerLat = listing.lat ?? sellerProfile?.lat ?? seller.lat;
    const sellerLng = listing.lng ?? sellerProfile?.lng ?? seller.lng;
    const sellerDistrict = listing.district ?? sellerProfile?.district ?? seller.district;

    const deliveryOptions = computeDeliveryOptions({
      category: listing.category,
      allowedMethods: listing.deliveryMethods,
      sellerCity: listing.city,
      sellerProvince: listing.province,
      sellerDistrict,
      sellerLat,
      sellerLng,
      buyerCity: args.buyerCity,
      buyerProvince: args.buyerProvince,
      buyerDistrict: args.buyerDistrict,
      buyerLat: buyerCoords?.lat,
      buyerLng: buyerCoords?.lng,
      qty: args.qty,
      unit: listing.unit,
      localShippingFeeIdr: listing.localShippingFeeIdr,
      intercityShippingFeeIdr: listing.intercityShippingFeeIdr,
      estimatedDistanceKm: args.estimatedDistanceKm,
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
      distanceKm: chosen?.distanceKm ?? deliveryOptions[0]?.distanceKm ?? null,
      distanceSource: chosen?.distanceSource ?? deliveryOptions[0]?.distanceSource ?? "fallback",
      sellerCity: listing.city,
      sellerProvince: listing.province,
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
    buyerDistrict: v.optional(v.string()),
    buyerLat: v.optional(v.number()),
    buyerLng: v.optional(v.number()),
    shippingAddress: v.optional(v.string()),
    notes: v.optional(v.string()),
    paymentMethodLabel: v.optional(v.string()),
    estimatedDistanceKm: v.optional(v.number()),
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
      return {
        ok: true as const,
        orderId: existing._id,
        orderCode: existing.orderCode,
        status: existing.status,
        subtotal: existing.subtotal,
        shippingFee: existing.shippingFee,
        total: existing.total,
        paymentExpiresAt: existing.paymentExpiresAt,
        paymentMode: existing.paymentMode,
      };
    }

    if (user.role !== "admin") {
      await enforceRateLimit(ctx, {
        key: `orders:create:user:${user._id}`,
        windowMs: 15 * 60 * 1000,
        maxAttempts: 20,
        message: "Terlalu banyak pesanan dalam waktu singkat. Coba lagi beberapa menit lagi.",
      });
    }

    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    if (listing.sellerId === user._id) {
      throw new ConvexError("Anda tidak dapat memesan bahan milik sendiri.");
    }
    const [seller, sellerProfile] = await Promise.all([
      ctx.db.get("users", listing.sellerId),
      ctx.db
        .query("sellerProfiles")
        .withIndex("by_user", (q) => q.eq("userId", listing.sellerId))
        .unique(),
    ]);
    if (!seller || seller.status !== "active") {
      throw new ConvexError("Penjual bahan ini sedang tidak aktif.");
    }

    const now = Date.now();
    if (listing.status !== "terbit" || listing.safetyDecision === "diblokir") {
      throw new ConvexError("Bahan tidak berstatus terbit atau sedang ditahan kebijakan keselamatan.");
    }
    if (listing.expiresAt !== undefined && listing.expiresAt <= now) {
      await ctx.db.patch("listings", listing._id, {
        status: "kedaluwarsa",
        updatedAt: now,
      });
      // Return typed failure instead of throwing so Convex commits the expiry patch
      return {
        ok: false as const,
        expired: true as const,
        message: "Masa tayang bahan ini sudah habis.",
      };
    }
    const normalizedQty = isWeightUnit(listing.unit)
      ? Number(args.qty.toFixed(3))
      : args.qty;
    if (!Number.isFinite(normalizedQty) || normalizedQty < listing.minOrder) {
      throw new ConvexError(
        `Jumlah minimal pemesanan adalah ${listing.minOrder} ${listing.unit}.`,
      );
    }
    if (!isWeightUnit(listing.unit) && !Number.isInteger(normalizedQty)) {
      throw new ConvexError(`Jumlah pesanan untuk satuan ${listing.unit} harus bilangan bulat.`);
    }
    if (normalizedQty > listing.stock) {
      throw new ConvexError(
        `Stok tidak mencukupi. Sisa stok saat ini: ${listing.stock} ${listing.unit}.`,
      );
    }

    const buyerProvince = cleanRequiredText(args.buyerProvince, "Provinsi pembeli", 80);
    const buyerCity = cleanRequiredText(args.buyerCity, "Kota/Kabupaten pembeli", 80);
    const buyerDistrict = cleanOptionalText(args.buyerDistrict, 80);
    const explicitBuyerCoords = validateOptionalCoordinates(args.buyerLat, args.buyerLng);
    const buyerSameAsProfileCity =
      user.city &&
      user.city.trim().toLowerCase() === buyerCity.trim().toLowerCase();
    const resolvedBuyerLat =
      explicitBuyerCoords?.lat ?? (buyerSameAsProfileCity ? user.lat : undefined);
    const resolvedBuyerLng =
      explicitBuyerCoords?.lng ?? (buyerSameAsProfileCity ? user.lng : undefined);
    const sellerLat = listing.lat ?? sellerProfile?.lat ?? seller.lat;
    const sellerLng = listing.lng ?? sellerProfile?.lng ?? seller.lng;
    const sellerDistrict = listing.district ?? sellerProfile?.district ?? seller.district;

    const manualDistanceKm =
      args.estimatedDistanceKm !== undefined
        ? Number.isFinite(args.estimatedDistanceKm) &&
          args.estimatedDistanceKm >= 0 &&
          args.estimatedDistanceKm <= 5000
          ? Number(args.estimatedDistanceKm.toFixed(1))
          : (() => {
              throw new ConvexError("Estimasi jarak pengiriman tidak valid.");
            })()
        : undefined;

    const options = computeDeliveryOptions({
      category: listing.category,
      allowedMethods: listing.deliveryMethods,
      sellerCity: listing.city,
      sellerProvince: listing.province,
      sellerDistrict,
      sellerLat,
      sellerLng,
      buyerCity,
      buyerProvince,
      buyerDistrict: buyerDistrict ?? (buyerSameAsProfileCity ? user.district : undefined),
      buyerLat: resolvedBuyerLat,
      buyerLng: resolvedBuyerLng,
      qty: normalizedQty,
      unit: listing.unit,
      localShippingFeeIdr: listing.localShippingFeeIdr,
      intercityShippingFeeIdr: listing.intercityShippingFeeIdr,
      estimatedDistanceKm: manualDistanceKm,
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

    const subtotal = Math.round(normalizedQty * listing.pricePerUnit);
    if (listing.pricePerUnit > 0 && subtotal <= 0) {
      throw new ConvexError("Jumlah pesanan terlalu kecil untuk dihitung.");
    }

    // Atomic transactional stock deduction inside Convex mutation
    const rawRemaining = listing.stock - normalizedQty;
    const remainingStock = rawRemaining <= 1e-6 ? 0 : Number(rawRemaining.toFixed(3));
    await ctx.db.patch("listings", listing._id, {
      stock: remainingStock,
      status: remainingStock === 0 ? "habis" : listing.status,
      updatedAt: now,
    });

    const shippingFee = chosen.feeIdr;
    const total = subtotal + shippingFee;
    const orderCode = await buildUniqueOrderCode(ctx, now);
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
      qty: normalizedQty,
      unitPrice: listing.pricePerUnit,
      subtotal,
      shippingFee,
      total,
      deliveryMethod: args.deliveryMethod,
      buyerCity,
      buyerProvince,
      shippingAddress,
      notes: cleanOptionalText(args.notes, 300),
      paymentMethodLabel: cleanOptionalText(args.paymentMethodLabel, 120),
      estimatedDistanceKm: chosen.distanceKm,
      distanceSource: chosen.distanceSource,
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
      ok: true as const,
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
    if (!isDemoPaymentEnabled()) {
      throw new ConvexError("Simulasi pembayaran demo dinonaktifkan di lingkungan ini.");
    }
    const { user } = await requireRole(ctx, args.sessionToken, ["buyer", "seller", "admin"]);
    const order = await ctx.db.get("orders", args.orderId);
    if (!order || (order.buyerId !== user._id && user.role !== "admin")) {
      throw new ConvexError("Pesanan tidak ditemukan.");
    }
    if (order.status === "dibayar") {
      return {
        ok: true as const,
        orderId: order._id,
        status: "dibayar" as const,
        paymentMode: "demo" as const,
      };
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
      // Return typed failure instead of throwing so Convex commits expiry and stock restoration
      return {
        ok: false as const,
        expired: true as const,
        orderId: order._id,
        status: "kedaluwarsa_bayar" as const,
        message: "Batas waktu pembayaran telah habis. Stok dikembalikan ke katalog.",
      };
    }

    await ctx.db.patch("orders", order._id, {
      status: "dibayar",
      paidAt: now,
    });

    return {
      ok: true as const,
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
    const { user } = await requireVerifiedSeller(ctx, args.sessionToken);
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
    const { user } = await requireVerifiedSeller(ctx, args.sessionToken);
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
    const { user, session } = await requireAuth(ctx, args.sessionToken);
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
    if (isSeller && !isAdmin && !isBuyer && !session.sellerVerifiedAt) {
      throw new ConvexError(
        "Verifikasi ulang kata sandi penjual diperlukan sebelum membatalkan atau menolak pesanan.",
      );
    }
    if (!canTransitionOrder(order.status, "dibatalkan")) {
      throw new ConvexError(`Pesanan berstatus ${order.status} tidak dapat dibatalkan.`);
    }
    if (isBuyer && !isSeller && !isAdmin && order.status !== "dibuat") {
      throw new ConvexError(
        "Pesanan yang sudah dibayar tidak dapat dibatalkan sepihak oleh pembeli. Hubungi penjual atau admin.",
      );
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
      .take(100);

    const filtered = args.status ? rows.filter((o) => o.status === args.status) : rows;
    return await enrichOrdersBatch(ctx, filtered, "buyer");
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
      .take(100);

    const filtered = args.status ? rows.filter((o) => o.status === args.status) : rows;
    return await enrichOrdersBatch(ctx, filtered, "seller");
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

    const [enriched] = await enrichOrdersBatch(
      ctx,
      [order],
      isAdmin ? "admin" : isSeller ? "seller" : "buyer",
    );
    return enriched ?? null;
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
