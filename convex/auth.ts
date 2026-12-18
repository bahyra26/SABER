import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { saberCategory } from "./lib/validators";
import { resolveCityCoordinates, validateOptionalCoordinates } from "./lib/geo";
import {
  EMAIL_MAX_ATTEMPTS,
  EMAIL_RESEND_COOLDOWN_MS,
  EMAIL_VERIFICATION_TTL_MS,
  cleanOptionalText,
  cleanRequiredText,
  constantTimeEqualHex,
  enforceRateLimit,
  generateOtpCode,
  generateRawToken,
  getSessionExpiry,
  hashPassword,
  isDemoAuthEnabled,
  isDemoOtpPreviewEnabled,
  normalizeEmail,
  requireAuth,
  requireVerifiedEmail,
  resolveSellerVerificationStatus,
  resolveSession,
  sanitizeAvatarUrl,
  sanitizeUserPublic,
  sha256Hex,
  validatePassword,
  verifyPassword,
} from "./lib/security";

async function issueEmailVerification(
  ctx: MutationCtx,
  input: { userId: Id<"users">; email: string; name: string },
) {
  const now = Date.now();
  // Invalidate recent unused verification codes for this user (bounded)
  const existing = await ctx.db
    .query("emailVerifications")
    .withIndex("by_user", (q) => q.eq("userId", input.userId))
    .order("desc")
    .take(100);
  for (const row of existing) {
    if (!row.usedAt && row.expiresAt > now) {
      await ctx.db.patch("emailVerifications", row._id, { usedAt: now });
    }
  }

  const code = generateOtpCode();
  const token = generateRawToken();
  const [codeHash, tokenHash] = await Promise.all([
    sha256Hex(code),
    sha256Hex(token),
  ]);
  const expiresAt = now + EMAIL_VERIFICATION_TTL_MS;

  await ctx.db.insert("emailVerifications", {
    userId: input.userId,
    email: input.email,
    codeHash,
    tokenHash,
    expiresAt,
    attempts: 0,
    createdAt: now,
  });

  await ctx.scheduler.runAfter(0, internal.email.sendVerificationEmail, {
    to: input.email,
    name: input.name,
    code,
    token,
    expiresInMinutes: Math.round(EMAIL_VERIFICATION_TTL_MS / 60_000),
  });

  const liveProviderConfigured = Boolean(process.env.RESEND_API_KEY);
  const allowDemoPreview = !liveProviderConfigured && isDemoOtpPreviewEnabled();
  return {
    expiresAt,
    cooldownSeconds: Math.round(EMAIL_RESEND_COOLDOWN_MS / 1000),
    deliveryMode: liveProviderConfigured ? ("resend" as const) : ("demo" as const),
    demoVerificationPreview: allowDemoPreview
      ? {
          code,
          token,
          notice:
            "Mode Demo (ALLOW_DEMO_OTP_PREVIEW=true): gunakan kode OTP atau token ini untuk menguji verifikasi email.",
        }
      : undefined,
  };
}

export const register = mutation({
  args: {
    name: v.string(),
    email: v.string(),
    password: v.string(),
    role: v.optional(v.literal("buyer")),
    province: v.optional(v.string()),
    city: v.optional(v.string()),
    whatsapp: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const email = normalizeEmail(args.email);
    await enforceRateLimit(ctx, {
      key: `auth:register:email:${email}`,
      windowMs: 15 * 60 * 1000,
      maxAttempts: 5,
      message: "Terlalu banyak percobaan pendaftaran untuk email ini. Coba lagi nanti.",
    });
    await enforceRateLimit(ctx, {
      key: "auth:register:global",
      windowMs: 60 * 1000,
      maxAttempts: 30,
      message: "Pendaftaran sedang padat. Silakan coba lagi dalam 1 menit.",
    });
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
      role: "buyer",
      status: "active",
      province,
      city,
      whatsapp,
      onboarded: false,
      emailVerified: false,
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
      sellerVerifiedAt: undefined,
      createdAt: now,
    });

    const verification = await issueEmailVerification(ctx, {
      userId,
      email,
      name,
    });

    const user = (await ctx.db.get("users", userId))!;
    return {
      sessionToken: rawToken,
      expiresAt,
      user: sanitizeUserPublic(user),
      emailVerification: verification,
    };
  },
});

export const resendVerification = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    email: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const liveProviderConfigured = Boolean(process.env.RESEND_API_KEY);
    if (!liveProviderConfigured && !isDemoOtpPreviewEnabled()) {
      throw new ConvexError(
        "Layanan email verifikasi belum dikonfigurasi di server.",
      );
    }

    const genericSuccess = () => ({
      sent: true,
      expiresAt: Date.now() + EMAIL_VERIFICATION_TTL_MS,
      cooldownSeconds: Math.round(EMAIL_RESEND_COOLDOWN_MS / 1000),
      deliveryMode: liveProviderConfigured ? ("resend" as const) : ("demo" as const),
      demoVerificationPreview: undefined,
    });

    const isAuthed = Boolean(args.sessionToken);
    let user = null;
    if (args.sessionToken) {
      const resolved = await requireAuth(ctx, args.sessionToken);
      user = resolved.user;
    } else if (args.email) {
      const email = normalizeEmail(args.email);
      user = await ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", email))
        .unique();
      if (!user || user.emailVerified) {
        return genericSuccess();
      }
    } else {
      throw new ConvexError("Diperlukan sessionToken atau email untuk mengirim verifikasi.");
    }

    if (user.emailVerified) {
      throw new ConvexError("Email akun ini sudah terverifikasi.");
    }

    const now = Date.now();
    const recent = await ctx.db
      .query("emailVerifications")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .first();

    if (recent && now - recent.createdAt < EMAIL_RESEND_COOLDOWN_MS) {
      if (!isAuthed) {
        return genericSuccess();
      }
      const waitSec = Math.ceil(
        (EMAIL_RESEND_COOLDOWN_MS - (now - recent.createdAt)) / 1000,
      );
      throw new ConvexError(
        `Tunggu ${waitSec} detik sebelum meminta kode verifikasi baru.`,
      );
    }

    const verification = await issueEmailVerification(ctx, {
      userId: user._id,
      email: user.email,
      name: user.name,
    });

    return {
      sent: true,
      ...verification,
      demoVerificationPreview: isAuthed ? verification.demoVerificationPreview : undefined,
    };
  },
});

export const verifyEmailByCode = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    email: v.optional(v.string()),
    code: v.string(),
  },
  handler: async (ctx, args) => {
    const cleanedCode = args.code.trim();
    if (!/^\d{6}$/.test(cleanedCode)) {
      throw new ConvexError("Kode verifikasi harus berupa 6 digit angka.");
    }

    const isAuthed = Boolean(args.sessionToken);
    let user = null;
    if (args.sessionToken) {
      const resolved = await requireAuth(ctx, args.sessionToken);
      user = resolved.user;
      await enforceRateLimit(ctx, {
        key: `auth:verifyOtp:user:${user._id}`,
        windowMs: 15 * 60 * 1000,
        maxAttempts: 10,
        message: "Terlalu banyak percobaan verifikasi OTP. Coba lagi nanti.",
      });
    } else if (args.email) {
      const email = normalizeEmail(args.email);
      await enforceRateLimit(ctx, {
        key: `auth:verifyOtp:email:${email}`,
        windowMs: 15 * 60 * 1000,
        maxAttempts: 10,
        message: "Terlalu banyak percobaan verifikasi OTP. Coba lagi nanti.",
      });
      user = await ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", email))
        .unique();
    } else {
      throw new ConvexError("Sertakan sessionToken atau email beserta kode OTP.");
    }

    if (!user) {
      throw new ConvexError("Kode verifikasi tidak valid atau sudah kedaluwarsa.");
    }
    if (user.emailVerified) {
      if (!isAuthed) {
        throw new ConvexError("Kode verifikasi tidak valid atau sudah kedaluwarsa.");
      }
      const sellerProfile =
        user.role === "seller"
          ? await ctx.db
              .query("sellerProfiles")
              .withIndex("by_user", (q) => q.eq("userId", user._id))
              .unique()
          : null;
      return {
        verified: true,
        alreadyVerified: true,
        user: sanitizeUserPublic(user),
        sellerProfile,
      };
    }

    const now = Date.now();
    const record = await ctx.db
      .query("emailVerifications")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .first();

    if (!record || record.usedAt || record.expiresAt <= now) {
      throw new ConvexError(
        "Kode verifikasi sudah kedaluwarsa atau tidak ditemukan. Silakan kirim ulang kode.",
      );
    }

    if (record.attempts >= EMAIL_MAX_ATTEMPTS) {
      throw new ConvexError(
        "Batas percobaan kode OTP tercapai (5x). Silakan minta kode verifikasi baru.",
      );
    }

    const inputHash = await sha256Hex(cleanedCode);
    if (!constantTimeEqualHex(inputHash, record.codeHash)) {
      await ctx.db.patch("emailVerifications", record._id, {
        attempts: record.attempts + 1,
      });
      const remaining = Math.max(0, EMAIL_MAX_ATTEMPTS - (record.attempts + 1));
      throw new ConvexError(
        remaining > 0
          ? `Kode verifikasi salah. Sisa percobaan: ${remaining}.`
          : "Kode salah dan batas percobaan habis. Silakan kirim ulang kode baru.",
      );
    }

    await ctx.db.patch("emailVerifications", record._id, { usedAt: now });
    await ctx.db.patch("users", user._id, {
      emailVerified: true,
      emailVerifiedAt: now,
      updatedAt: now,
    });

    const updatedUser = (await ctx.db.get("users", user._id))!;
    const sellerProfile =
      isAuthed && updatedUser.role === "seller"
        ? await ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", updatedUser._id))
            .unique()
        : null;
    return {
      verified: true,
      alreadyVerified: false,
      verifiedAt: now,
      user: isAuthed ? sanitizeUserPublic(updatedUser) : null,
      sellerProfile,
    };
  },
});

export const verifyEmailByToken = mutation({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const trimmed = args.token.trim();
    if (trimmed.length < 16) {
      throw new ConvexError("Token verifikasi tidak valid.");
    }

    const tokenHash = await sha256Hex(trimmed);
    const record = await ctx.db
      .query("emailVerifications")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .unique();

    const now = Date.now();
    if (!record || record.usedAt || record.expiresAt <= now) {
      throw new ConvexError(
        "Tautan verifikasi tidak valid atau sudah kedaluwarsa. Silakan kirim ulang email verifikasi.",
      );
    }

    const user = await ctx.db.get("users", record.userId);
    if (!user) {
      throw new ConvexError("Akun tidak ditemukan.");
    }

    await ctx.db.patch("emailVerifications", record._id, { usedAt: now });
    if (!user.emailVerified) {
      await ctx.db.patch("users", user._id, {
        emailVerified: true,
        emailVerifiedAt: now,
        updatedAt: now,
      });
    }

    const updatedUser = (await ctx.db.get("users", user._id))!;
    return {
      verified: true,
      verifiedAt: updatedUser.emailVerifiedAt ?? now,
      user: null,
    };
  },
});

export const getVerificationStatus = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const now = Date.now();
    const latest = await ctx.db
      .query("emailVerifications")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .first();

    const hasPendingCode = Boolean(
      latest && !latest.usedAt && latest.expiresAt > now && latest.attempts < EMAIL_MAX_ATTEMPTS,
    );
    const canResendAt = latest
      ? Math.max(now, latest.createdAt + EMAIL_RESEND_COOLDOWN_MS)
      : now;

    return {
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      emailVerifiedAt: user.emailVerifiedAt ?? null,
      hasPendingCode,
      pendingExpiresAt: hasPendingCode ? latest!.expiresAt : null,
      canResendAt,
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
    await enforceRateLimit(ctx, {
      key: `auth:login:email:${email}`,
      windowMs: 15 * 60 * 1000,
      maxAttempts: 10,
      message: "Terlalu banyak percobaan masuk. Tunggu beberapa menit lalu coba lagi.",
    });

    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();

    if (!user || (user.isDemoAccount && !isDemoAuthEnabled())) {
      throw new ConvexError("Email atau kata sandi salah.");
    }

    const valid = await verifyPassword(args.password, user.passwordHash);
    if (!valid) {
      throw new ConvexError("Email atau kata sandi salah.");
    }
    if (user.status !== "active") {
      throw new ConvexError("Akun Anda sedang ditangguhkan. Hubungi admin SABER.");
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
      user.role !== "admin"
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
    if (!isDemoAuthEnabled()) {
      throw new ConvexError("Login akun demo dinonaktifkan di lingkungan ini.");
    }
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
      sellerVerifiedAt: user.role === "seller" ? now : undefined,
      createdAt: now,
    });

    const sellerProfile =
      user.role !== "admin"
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
      resolved.user.role !== "admin"
        ? await ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", resolved.user._id))
            .unique()
        : null;

    return {
      user: sanitizeUserPublic(resolved.user),
      sellerProfile,
      sessionExpiresAt: resolved.session.expiresAt,
      sellerSessionVerified: Boolean(resolved.session.sellerVerifiedAt),
    };
  },
});

export const completeOnboarding = mutation({
  args: {
    sessionToken: v.string(),
    name: v.optional(v.string()),
    province: v.string(),
    city: v.string(),
    district: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    whatsapp: v.string(),
    avatarUrl: v.optional(v.string()),
    address: v.optional(v.string()),
    buyerType: v.optional(
      v.union(
        v.literal("individu"),
        v.literal("umkm"),
        v.literal("perajin"),
        v.literal("industri"),
        v.literal("komunitas"),
      ),
    ),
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
    const district = cleanOptionalText(args.district, 80);
    const explicitCoords = validateOptionalCoordinates(args.lat, args.lng);
    const resolvedCoords =
      explicitCoords ?? resolveCityCoordinates(city, province, district) ?? undefined;
    const whatsapp = cleanRequiredText(args.whatsapp, "Nomor WhatsApp", 30);
    const name = args.name
      ? cleanRequiredText(args.name, "Nama", 100)
      : user.name;
    const now = Date.now();

    if (user.role === "seller" && args.businessName) {
      const businessName = cleanRequiredText(
        args.businessName,
        "Nama usaha UMKM",
        120,
      );
      const businessType = cleanRequiredText(
        args.businessType ?? "UMKM",
        "Jenis usaha",
        80,
      );
      const picName = cleanOptionalText(args.picName, 100) ?? name;
      const pickupAddress = cleanRequiredText(
        args.pickupAddress ?? args.address ?? city,
        "Alamat titik ambil (pickup)",
        240,
      );
      const operationalHours =
        cleanOptionalText(args.operationalHours, 120) ?? "Senin-Sabtu, 08.00-17.00 WIB";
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
          district,
          lat: resolvedCoords?.lat,
          lng: resolvedCoords?.lng,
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
          district,
          lat: resolvedCoords?.lat,
          lng: resolvedCoords?.lng,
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
      district: args.district !== undefined ? district : user.district,
      lat: resolvedCoords?.lat ?? user.lat,
      lng: resolvedCoords?.lng ?? user.lng,
      whatsapp,
      avatarUrl:
        args.avatarUrl !== undefined
          ? sanitizeAvatarUrl(args.avatarUrl)
          : user.avatarUrl,
      address:
        args.address !== undefined
          ? cleanOptionalText(args.address, 300)
          : user.address,
      buyerType: args.buyerType ?? user.buyerType,
      businessName:
        user.role !== "seller" && args.businessName !== undefined
          ? cleanOptionalText(args.businessName, 120)
          : user.businessName,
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

export const activateSeller = mutation({
  args: {
    sessionToken: v.string(),
    email: v.string(),
    password: v.string(),
    businessName: v.string(),
    businessType: v.string(),
    picName: v.string(),
    whatsapp: v.string(),
    province: v.string(),
    city: v.string(),
    district: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    address: v.string(),
    pickupAddress: v.string(),
    operationalHours: v.optional(v.string()),
    description: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    if (user.role === "admin") {
      throw new ConvexError("Akun admin tidak dapat diaktifkan sebagai penjual.");
    }
    requireVerifiedEmail(user);
    await enforceRateLimit(ctx, {
      key: `auth:activateSeller:user:${user._id}`,
      windowMs: 15 * 60 * 1000,
      maxAttempts: 8,
      message: "Terlalu banyak percobaan pengajuan penjual. Coba lagi beberapa menit lagi.",
    });
    const email = normalizeEmail(args.email);
    if (email !== user.email) {
      throw new ConvexError("Email verifikasi harus sama dengan akun pembeli yang sedang masuk.");
    }
    const valid = await verifyPassword(args.password, user.passwordHash);
    if (!valid) {
      throw new ConvexError("Kata sandi akun tidak sesuai.");
    }

    const now = Date.now();
    const businessName = cleanRequiredText(args.businessName, "Nama usaha UMKM", 120);
    const businessType = cleanRequiredText(args.businessType, "Jenis usaha", 80);
    const picName = cleanRequiredText(args.picName, "Nama penanggung jawab", 100);
    const whatsapp = cleanRequiredText(args.whatsapp, "Nomor WhatsApp", 30);
    const province = cleanRequiredText(args.province, "Provinsi", 80);
    const city = cleanRequiredText(args.city, "Kota/Kabupaten", 80);
    const district = cleanOptionalText(args.district, 80);
    const explicitCoords = validateOptionalCoordinates(args.lat, args.lng);
    const resolvedCoords =
      explicitCoords ?? resolveCityCoordinates(city, province, district) ?? undefined;
    const address = cleanRequiredText(args.address, "Alamat toko", 300);
    const pickupAddress = cleanRequiredText(args.pickupAddress, "Lokasi pickup", 240);
    const operationalHours =
      cleanOptionalText(args.operationalHours, 120) ?? "Senin-Sabtu, 08.00-17.00 WIB";
    const description = cleanOptionalText(args.description, 500);

    const existingProfile = await ctx.db
      .query("sellerProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const existingApproval = resolveSellerVerificationStatus(existingProfile);
    const alreadyApprovedSeller =
      user.role === "seller" && existingApproval === "disetujui";

    if (existingApproval === "menunggu_verifikasi") {
      throw new ConvexError(
        "Pengajuan toko UMKM Anda sudah masuk dan sedang ditinjau oleh admin. Harap tunggu hasil verifikasi.",
      );
    }

    await ctx.db.patch("users", user._id, {
      // Keep role as "buyer" until an admin explicitly approves the seller application
      ...(alreadyApprovedSeller ? {} : { role: "buyer" as const }),
      province,
      city,
      district: args.district !== undefined ? district : user.district,
      lat: resolvedCoords?.lat ?? user.lat,
      lng: resolvedCoords?.lng ?? user.lng,
      whatsapp,
      address,
      avatarUrl:
        args.avatarUrl !== undefined
          ? sanitizeAvatarUrl(args.avatarUrl)
          : user.avatarUrl,
      onboarded: true,
      updatedAt: now,
    });

    if (existingProfile) {
      await ctx.db.patch("sellerProfiles", existingProfile._id, {
        businessName,
        businessType,
        picName,
        province,
        city,
        district: args.district !== undefined ? district : existingProfile.district,
        lat: resolvedCoords?.lat ?? existingProfile.lat,
        lng: resolvedCoords?.lng ?? existingProfile.lng,
        pickupAddress,
        operationalHours,
        description,
        ...(alreadyApprovedSeller
          ? {}
          : {
              verifiedBadge: false,
              verificationStatus: "menunggu_verifikasi" as const,
              verificationNote: undefined,
              reviewedBy: undefined,
              reviewedAt: undefined,
            }),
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
        district,
        lat: resolvedCoords?.lat,
        lng: resolvedCoords?.lng,
        pickupAddress,
        operationalHours,
        description,
        verifiedBadge: false,
        verificationStatus: "menunggu_verifikasi",
        createdAt: now,
        updatedAt: now,
      });
    }

    const updatedUser = (await ctx.db.get("users", user._id))!;
    const sellerProfile = await ctx.db
      .query("sellerProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();

    return {
      user: sanitizeUserPublic(updatedUser),
      sellerProfile,
      pendingAdminApproval: !alreadyApprovedSeller,
    };
  },
});

export const verifySellerCredentials = mutation({
  args: {
    sessionToken: v.string(),
    email: v.string(),
    password: v.string(),
  },
  handler: async (ctx, args) => {
    const { user, session } = await requireAuth(ctx, args.sessionToken);
    const sellerProfile = await ctx.db
      .query("sellerProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const approvalStatus = resolveSellerVerificationStatus(sellerProfile);

    if (user.role !== "seller") {
      if (approvalStatus === "menunggu_verifikasi") {
        throw new ConvexError(
          "Pengajuan toko UMKM Anda masih menunggu tinjauan dan persetujuan admin.",
        );
      }
      if (approvalStatus === "ditolak") {
        throw new ConvexError(
          "Pengajuan toko UMKM Anda ditolak oleh admin. Perbaiki data toko dan ajukan ulang.",
        );
      }
      throw new ConvexError("Akun Anda belum terdaftar sebagai penjual.");
    }
    if (approvalStatus === "menunggu_verifikasi" || approvalStatus === "ditolak") {
      throw new ConvexError(
        "Akun penjual Anda belum disetujui oleh admin. Tunggu hasil verifikasi admin.",
      );
    }
    await enforceRateLimit(ctx, {
      key: `auth:verifySeller:user:${user._id}`,
      windowMs: 15 * 60 * 1000,
      maxAttempts: 8,
      message: "Terlalu banyak percobaan verifikasi penjual. Coba lagi beberapa menit lagi.",
    });
    const email = normalizeEmail(args.email);
    if (email !== user.email) {
      throw new ConvexError("Email verifikasi tidak cocok dengan akun yang sedang masuk.");
    }
    const valid = await verifyPassword(args.password, user.passwordHash);
    if (!valid) {
      throw new ConvexError("Kata sandi akun tidak sesuai.");
    }
    await ctx.db.patch("sessions", session._id, {
      sellerVerifiedAt: Date.now(),
    });
    return {
      verified: true,
      user: sanitizeUserPublic(user),
      sellerProfile,
    };
  },
});

export const requestPasswordReset = mutation({
  args: {
    email: v.string(),
  },
  handler: async (ctx, args) => {
    const liveProviderConfigured = Boolean(process.env.RESEND_API_KEY);
    const allowDemoPreview = !liveProviderConfigured && isDemoOtpPreviewEnabled();
    if (!liveProviderConfigured && !allowDemoPreview) {
      throw new ConvexError(
        "Layanan email pengaturan ulang kata sandi belum dikonfigurasi di server.",
      );
    }

    const email = normalizeEmail(args.email);
    await enforceRateLimit(ctx, {
      key: `auth:pwdResetReq:email:${email}`,
      windowMs: 60 * 60 * 1000,
      maxAttempts: 5,
      message: "Terlalu banyak permintaan reset kata sandi. Coba lagi dalam 1 jam.",
    });
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();

    const genericMessage =
      "Jika email terdaftar, kode OTP dan tautan pengaturan ulang kata sandi telah dikirim ke email Anda.";

    if (!user || user.status !== "active") {
      return {
        sent: true,
        message: genericMessage,
        deliveryMode: liveProviderConfigured ? ("resend" as const) : ("demo" as const),
        demoResetPreview: undefined,
      };
    }

    const now = Date.now();
    const recent = await ctx.db
      .query("passwordResets")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .first();

    if (recent && now - recent.createdAt < EMAIL_RESEND_COOLDOWN_MS) {
      return {
        sent: true,
        message: genericMessage,
        deliveryMode: liveProviderConfigured ? ("resend" as const) : ("demo" as const),
        demoResetPreview: undefined,
      };
    }

    const existing = await ctx.db
      .query("passwordResets")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(100);
    for (const row of existing) {
      if (!row.usedAt && row.expiresAt > now) {
        await ctx.db.patch("passwordResets", row._id, { usedAt: now });
      }
    }

    const code = generateOtpCode();
    const token = generateRawToken();
    const [codeHash, tokenHash] = await Promise.all([
      sha256Hex(code),
      sha256Hex(token),
    ]);
    const expiresAt = now + EMAIL_VERIFICATION_TTL_MS;

    await ctx.db.insert("passwordResets", {
      userId: user._id,
      email: user.email,
      codeHash,
      tokenHash,
      expiresAt,
      attempts: 0,
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.email.sendPasswordResetEmail, {
      to: user.email,
      name: user.name,
      code,
      token,
      expiresInMinutes: Math.round(EMAIL_VERIFICATION_TTL_MS / 60_000),
    });

    return {
      sent: true,
      message: genericMessage,
      deliveryMode: liveProviderConfigured ? ("resend" as const) : ("demo" as const),
      demoResetPreview: allowDemoPreview
        ? {
            code,
            token,
            notice:
              "Mode Demo (ALLOW_DEMO_OTP_PREVIEW=true): gunakan kode OTP ini untuk mengatur ulang kata sandi.",
          }
        : undefined,
    };
  },
});

export const confirmPasswordReset = mutation({
  args: {
    token: v.optional(v.string()),
    email: v.optional(v.string()),
    code: v.optional(v.string()),
    newPassword: v.string(),
  },
  handler: async (ctx, args) => {
    validatePassword(args.newPassword);
    const now = Date.now();
    let record = null;

    if (args.token && args.token.trim().length >= 16) {
      const tokenHash = await sha256Hex(args.token.trim());
      await enforceRateLimit(ctx, {
        key: `auth:pwdResetConfirm:tok:${tokenHash.slice(0, 16)}`,
        windowMs: 15 * 60 * 1000,
        maxAttempts: 10,
      });
      record = await ctx.db
        .query("passwordResets")
        .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
        .unique();
    } else if (args.email && args.code) {
      const email = normalizeEmail(args.email);
      await enforceRateLimit(ctx, {
        key: `auth:pwdResetConfirm:email:${email}`,
        windowMs: 15 * 60 * 1000,
        maxAttempts: 10,
      });
      const cleanedCode = args.code.trim();
      if (!/^\d{6}$/.test(cleanedCode)) {
        throw new ConvexError("Kode OTP reset harus berupa 6 digit angka.");
      }
      const user = await ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", email))
        .unique();
      if (!user) {
        throw new ConvexError("Kode reset tidak valid atau sudah kedaluwarsa.");
      }
      const latest = await ctx.db
        .query("passwordResets")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .order("desc")
        .first();
      if (!latest || latest.usedAt || latest.expiresAt <= now) {
        throw new ConvexError("Kode reset tidak valid atau sudah kedaluwarsa.");
      }
      if (latest.attempts >= EMAIL_MAX_ATTEMPTS) {
        throw new ConvexError("Batas percobaan kode reset tercapai (5x). Minta kode baru.");
      }
      const inputHash = await sha256Hex(cleanedCode);
      if (!constantTimeEqualHex(inputHash, latest.codeHash)) {
        await ctx.db.patch("passwordResets", latest._id, {
          attempts: latest.attempts + 1,
        });
        throw new ConvexError("Kode OTP reset kata sandi salah.");
      }
      record = latest;
    } else {
      throw new ConvexError("Sertakan tautan token atau email beserta kode OTP 6 digit.");
    }

    if (!record || record.usedAt || record.expiresAt <= now) {
      throw new ConvexError("Tautan atau kode reset kata sandi sudah kedaluwarsa.");
    }

    const user = await ctx.db.get("users", record.userId);
    if (!user || user.status !== "active") {
      throw new ConvexError("Akun tidak ditemukan atau sedang ditangguhkan.");
    }

    const nextHash = await hashPassword(args.newPassword);
    await ctx.db.patch("passwordResets", record._id, { usedAt: now });
    await ctx.db.patch("users", user._id, {
      passwordHash: nextHash,
      updatedAt: now,
    });

    const allSessions = await ctx.db
      .query("sessions")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(100);
    for (const s of allSessions) {
      if (!s.revokedAt) {
        await ctx.db.patch("sessions", s._id, { revokedAt: now });
      }
    }

    return { ok: true };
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

    // Revoke other active sessions for this user (bounded)
    const allSessions = await ctx.db
      .query("sessions")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(100);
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
    if (!isDemoAuthEnabled()) return [];
    const users = await ctx.db.query("users").take(200);
    const demoUsers = users.filter((u) => u.isDemoAccount && u.demoKey);
    return demoUsers.map((u) => ({
      demoKey: u.demoKey!,
      name: u.name,
      email: u.email,
      role: u.role,
      city: u.city,
      province: u.province,
      emailVerified: Boolean(u.emailVerified),
    }));
  },
});
