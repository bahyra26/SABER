import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { saberCategory } from "./lib/validators";
import {
  cleanOptionalText,
  cleanRequiredText,
  generateRawToken,
  getSessionExpiry,
  hashPassword,
  normalizeEmail,
  requireAuth,
  resolveSession,
  sanitizeUserPublic,
  sha256Hex,
  validatePassword,
  verifyPassword,
} from "./lib/security";

export const register = mutation({
  args: {
    name: v.string(),
    email: v.string(),
    password: v.string(),
    role: v.union(v.literal("buyer"), v.literal("seller")),
    province: v.optional(v.string()),
    city: v.optional(v.string()),
    whatsapp: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const email = normalizeEmail(args.email);
    validatePassword(args.password);
    const name = cleanRequiredText(args.name, "Nama lengkap", 100);
    const province = cleanOptionalText(args.province, 80) ?? "";
    const city = cleanOptionalText(args.city, 80) ?? "";
    const whatsapp = cleanOptionalText(args.whatsapp, 30) ?? "";

    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing) {
      throw new ConvexError("Email ini sudah terdaftar. Silakan masuk.");
    }

    const now = Date.now();
    const passwordHash = await hashPassword(args.password);

    const userId = await ctx.db.insert("users", {
      name,
      email,
      passwordHash,
      role: args.role,
      status: "active",
      province,
      city,
      whatsapp,
      onboarded: false,
      buyerInterests: [],
      isDemoAccount: false,
      createdAt: now,
      updatedAt: now,
    });

    const rawToken = generateRawToken();
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = getSessionExpiry(now);

    await ctx.db.insert("sessions", {
      userId,
      tokenHash,
      expiresAt,
      createdAt: now,
    });

    const user = (await ctx.db.get("users", userId))!;
    return {
      sessionToken: rawToken,
      expiresAt,
      user: sanitizeUserPublic(user),
    };
  },
});

export const login = mutation({
  args: {
    email: v.string(),
    password: v.string(),
  },
  handler: async (ctx, args) => {
    const email = normalizeEmail(args.email);
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();

    if (!user) {
      throw new ConvexError("Email atau kata sandi salah.");
    }
    if (user.status !== "active") {
      throw new ConvexError("Akun Anda sedang ditangguhkan. Hubungi admin SABER.");
    }

    const valid = await verifyPassword(args.password, user.passwordHash);
    if (!valid) {
      throw new ConvexError("Email atau kata sandi salah.");
    }

    const now = Date.now();
    const rawToken = generateRawToken();
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = getSessionExpiry(now);

    await ctx.db.insert("sessions", {
      userId: user._id,
      tokenHash,
      expiresAt,
      createdAt: now,
    });

    const sellerProfile =
      user.role === "seller"
        ? await ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", user._id))
            .unique()
        : null;

    return {
      sessionToken: rawToken,
      expiresAt,
      user: sanitizeUserPublic(user),
      sellerProfile,
    };
  },
});

export const loginDemo = mutation({
  args: {
    demoKey: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_demoKey", (q) => q.eq("demoKey", args.demoKey.trim()))
      .unique();

    if (!user || !user.isDemoAccount) {
      throw new ConvexError(
        "Akun demo tidak ditemukan. Jalankan seed:seedDemoData terlebih dahulu.",
      );
    }
    if (user.status !== "active") {
      throw new ConvexError("Akun demo sedang ditangguhkan.");
    }

    const now = Date.now();
    const rawToken = generateRawToken();
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = getSessionExpiry(now);

    await ctx.db.insert("sessions", {
      userId: user._id,
      tokenHash,
      expiresAt,
      createdAt: now,
    });

    const sellerProfile =
      user.role === "seller"
        ? await ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", user._id))
            .unique()
        : null;

    return {
      sessionToken: rawToken,
      expiresAt,
      user: sanitizeUserPublic(user),
      sellerProfile,
    };
  },
});

export const logout = mutation({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const resolved = await resolveSession(ctx, args.sessionToken);
    if (!resolved) return { ok: true };
    await ctx.db.patch("sessions", resolved.session._id, {
      revokedAt: Date.now(),
    });
    return { ok: true };
  },
});

export const me = query({
  args: {
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const resolved = await resolveSession(ctx, args.sessionToken);
    if (!resolved) return null;

    const sellerProfile =
      resolved.user.role === "seller"
        ? await ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", resolved.user._id))
            .unique()
        : null;

    return {
      user: sanitizeUserPublic(resolved.user),
      sellerProfile,
      sessionExpiresAt: resolved.session.expiresAt,
    };
  },
});

export const completeOnboarding = mutation({
  args: {
    sessionToken: v.string(),
    name: v.optional(v.string()),
    province: v.string(),
    city: v.string(),
    whatsapp: v.string(),
    // Seller-specific fields
    businessName: v.optional(v.string()),
    businessType: v.optional(v.string()),
    picName: v.optional(v.string()),
    pickupAddress: v.optional(v.string()),
    operationalHours: v.optional(v.string()),
    description: v.optional(v.string()),
    // Buyer-specific fields
    buyerInterests: v.optional(v.array(saberCategory)),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const province = cleanRequiredText(args.province, "Provinsi", 80);
    const city = cleanRequiredText(args.city, "Kota/Kabupaten", 80);
    const whatsapp = cleanRequiredText(args.whatsapp, "Nomor WhatsApp", 30);
    const name = args.name
      ? cleanRequiredText(args.name, "Nama", 100)
      : user.name;
    const now = Date.now();

    if (user.role === "seller") {
      const businessName = cleanRequiredText(
        args.businessName ?? "",
        "Nama usaha UMKM",
        120,
      );
      const businessType = cleanRequiredText(
        args.businessType ?? "",
        "Jenis usaha",
        80,
      );
      const picName = cleanOptionalText(args.picName, 100) ?? name;
      const pickupAddress = cleanRequiredText(
        args.pickupAddress ?? "",
        "Alamat titik ambil (pickup)",
        240,
      );
      const operationalHours =
        cleanOptionalText(args.operationalHours, 120) ?? "Senin–Sabtu, 08.00–17.00 WIB";
      const description = cleanOptionalText(args.description, 500);

      const existingProfile = await ctx.db
        .query("sellerProfiles")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .unique();

      if (existingProfile) {
        await ctx.db.patch("sellerProfiles", existingProfile._id, {
          businessName,
          businessType,
          picName,
          province,
          city,
          pickupAddress,
          operationalHours,
          description,
          updatedAt: now,
        });
      } else {
        await ctx.db.insert("sellerProfiles", {
          userId: user._id,
          businessName,
          businessType,
          picName,
          province,
          city,
          pickupAddress,
          operationalHours,
          description,
          verifiedBadge: false,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    await ctx.db.patch("users", user._id, {
      name,
      province,
      city,
      whatsapp,
      buyerInterests: args.buyerInterests ?? user.buyerInterests ?? [],
      onboarded: true,
      updatedAt: now,
    });

    const updatedUser = (await ctx.db.get("users", user._id))!;
    const sellerProfile =
      updatedUser.role === "seller"
        ? await ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", updatedUser._id))
            .unique()
        : null;

    return {
      user: sanitizeUserPublic(updatedUser),
      sellerProfile,
    };
  },
});

export const changePassword = mutation({
  args: {
    sessionToken: v.string(),
    currentPassword: v.string(),
    newPassword: v.string(),
  },
  handler: async (ctx, args) => {
    const { user, session } = await requireAuth(ctx, args.sessionToken);
    const valid = await verifyPassword(args.currentPassword, user.passwordHash);
    if (!valid) {
      throw new ConvexError("Kata sandi saat ini tidak sesuai.");
    }
    validatePassword(args.newPassword);
    const nextHash = await hashPassword(args.newPassword);
    const now = Date.now();
    await ctx.db.patch("users", user._id, {
      passwordHash: nextHash,
      updatedAt: now,
    });

    // Revoke other active sessions for this user
    const allSessions = await ctx.db
      .query("sessions")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    for (const s of allSessions) {
      if (s._id !== session._id && !s.revokedAt) {
        await ctx.db.patch("sessions", s._id, { revokedAt: now });
      }
    }

    return { ok: true };
  },
});

export const listDemoAccounts = query({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").collect();
    const demoUsers = users.filter((u) => u.isDemoAccount && u.demoKey);
    return demoUsers.map((u) => ({
      demoKey: u.demoKey!,
      name: u.name,
      email: u.email,
      role: u.role,
      city: u.city,
      province: u.province,
    }));
  },
});
