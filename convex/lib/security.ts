import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

const PBKDF2_ITERATIONS = 100_000;
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 hari
export const EMAIL_VERIFICATION_TTL_MS = 15 * 60 * 1000; // 15 menit
export const EMAIL_RESEND_COOLDOWN_MS = 60 * 1000; // 60 detik
export const EMAIL_MAX_ATTEMPTS = 5;
export const MAX_STORAGE_PHOTO_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_CONTENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export function isDemoAuthEnabled(): boolean {
  return process.env.ALLOW_DEMO_AUTH === "true";
}

export function isDemoOtpPreviewEnabled(): boolean {
  return process.env.ALLOW_DEMO_OTP_PREVIEW === "true";
}

export function isDemoPaymentEnabled(): boolean {
  return process.env.ENABLE_DEMO_PAYMENT === "true";
}

export function isDemoSeedEnabled(): boolean {
  return process.env.ALLOW_DEMO_SEED === "true";
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isAllowedPhotoHost(hostname: string): boolean {
  if (process.env.ALLOW_EXTERNAL_PHOTO_URLS === "true") return true;
  const host = hostname.toLowerCase();
  if (
    host === "saber.web.id" ||
    host.endsWith(".saber.web.id") ||
    host.endsWith(".convex.cloud") ||
    host.endsWith(".convex.site")
  ) {
    return true;
  }
  const appBase = process.env.APP_BASE_URL?.trim();
  if (appBase) {
    try {
      if (new URL(appBase).hostname.toLowerCase() === host) return true;
    } catch {
      // Ignore malformed APP_BASE_URL
    }
  }
  return false;
}

export function validateSafePhotoUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1000) {
    throw new ConvexError("URL foto tidak valid.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ConvexError("URL foto harus berupa tautan https yang valid.");
  }
  if (parsed.protocol !== "https:") {
    throw new ConvexError("URL foto harus menggunakan protokol https.");
  }
  if (!isAllowedPhotoHost(parsed.hostname)) {
    throw new ConvexError(
      "URL foto eksternal tidak diizinkan. Unggah foto langsung ke storage SABER.",
    );
  }
  return trimmed;
}

export function sanitizeAvatarUrl(rawUrl: string | undefined): string | undefined {
  if (rawUrl === undefined) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("https://")) {
    if (trimmed.length > 500) {
      throw new ConvexError("URL foto profil terlalu panjang.");
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:") {
        throw new ConvexError("URL foto profil harus menggunakan https.");
      }
      return trimmed;
    } catch {
      throw new ConvexError("URL foto profil tidak valid.");
    }
  }
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    if (trimmed.length > 100_000) {
      throw new ConvexError(
        "Foto profil terlalu besar untuk disimpan langsung. Unggah melalui storage gambar.",
      );
    }
    return trimmed;
  }
  throw new ConvexError("Format URL foto profil tidak didukung.");
}

export async function validateStoredPhotoIds(
  ctx: MutationCtx,
  photoIds: readonly Id<"_storage">[],
  actorUserId?: Id<"users">,
  actorRole?: Doc<"users">["role"],
): Promise<Id<"_storage">[]> {
  const limited = Array.from(new Set(photoIds)).slice(0, 4);
  const now = Date.now();
  for (const id of limited) {
    const meta = await ctx.db.system.get("_storage", id);
    if (!meta) {
      throw new ConvexError("File foto tidak ditemukan di storage.");
    }
    if (!meta.contentType || !ALLOWED_IMAGE_CONTENT_TYPES.has(meta.contentType)) {
      throw new ConvexError("File foto harus berupa gambar JPEG, PNG, atau WebP.");
    }
    if (meta.size <= 0 || meta.size > MAX_STORAGE_PHOTO_BYTES) {
      throw new ConvexError("Ukuran setiap foto maksimal 5 MiB.");
    }
    if (actorUserId) {
      const ownership = await ctx.db
        .query("uploadedFiles")
        .withIndex("by_storageId", (q) => q.eq("storageId", id))
        .unique();
      if (ownership) {
        if (ownership.ownerId !== actorUserId && actorRole !== "admin") {
          throw new ConvexError("File foto ini milik pengguna lain dan tidak dapat digunakan.");
        }
      } else {
        await ctx.db.insert("uploadedFiles", {
          storageId: id,
          ownerId: actorUserId,
          createdAt: now,
        });
      }
    }
  }
  return limited;
}

export async function safeDeleteStoredPhoto(
  ctx: MutationCtx,
  storageId: Id<"_storage">,
  actorUserId: Id<"users">,
  actorRole: Doc<"users">["role"],
  excludeListingId?: Id<"listings">,
): Promise<boolean> {
  const ownership = await ctx.db
    .query("uploadedFiles")
    .withIndex("by_storageId", (q) => q.eq("storageId", storageId))
    .unique();

  // Only delete files whose ownership is explicitly verified for this actor (or admin)
  if (!ownership) return false;
  if (ownership.ownerId !== actorUserId && actorRole !== "admin") {
    return false;
  }

  const ownerListings = await ctx.db
    .query("listings")
    .withIndex("by_seller", (q) => q.eq("sellerId", ownership.ownerId))
    .take(200);
  const stillReferenced = ownerListings.some(
    (item) => item._id !== excludeListingId && item.photoIds.includes(storageId),
  );
  if (stillReferenced) return false;

  await ctx.storage.delete(storageId).catch(() => {});
  await ctx.db.delete("uploadedFiles", ownership._id).catch(() => {});
  return true;
}

export async function enforceRateLimit(
  ctx: MutationCtx,
  input: {
    key: string;
    windowMs: number;
    maxAttempts: number;
    message?: string;
  },
): Promise<void> {
  const now = Date.now();
  const windowStart = Math.floor(now / input.windowMs) * input.windowMs;
  const existing = await ctx.db
    .query("rateLimits")
    .withIndex("by_key", (q) => q.eq("key", input.key))
    .unique();

  if (!existing) {
    await ctx.db.insert("rateLimits", {
      key: input.key,
      windowStart,
      count: 1,
    });
    return;
  }

  if (existing.windowStart !== windowStart) {
    await ctx.db.patch("rateLimits", existing._id, {
      windowStart,
      count: 1,
    });
    return;
  }

  if (existing.count >= input.maxAttempts) {
    throw new ConvexError(
      input.message ?? "Terlalu banyak percobaan. Silakan tunggu beberapa menit lalu coba lagi.",
    );
  }

  await ctx.db.patch("rateLimits", existing._id, {
    count: existing.count + 1,
  });
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return bytesToHex(new Uint8Array(digest));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: PBKDF2_ITERATIONS,
    },
    keyMaterial,
    256,
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derived))}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") return false;
  const iterations = Number(parts[1]);
  if (!Number.isSafeInteger(iterations) || iterations < 10_000) return false;
  const salt = hexToBytes(parts[2]);
  const expectedHex = parts[3];

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: salt.buffer as ArrayBuffer,
      iterations,
    },
    keyMaterial,
    256,
  );
  const actualHex = bytesToHex(new Uint8Array(derived));
  return constantTimeEqual(actualHex, expectedHex);
}

export function generateRawToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function generateOtpCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(arr[0] % 1_000_000).padStart(6, "0");
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  return constantTimeEqual(a, b);
}

export function getSessionExpiry(now = Date.now()): number {
  return now + SESSION_DURATION_MS;
}

export function normalizeEmail(email: string): string {
  const cleaned = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned) || cleaned.length > 160) {
    throw new ConvexError("Format email tidak valid.");
  }
  return cleaned;
}

export function validatePassword(password: string): void {
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    throw new ConvexError("Kata sandi harus terdiri dari 8 hingga 128 karakter.");
  }
}

export function cleanRequiredText(
  value: string,
  fieldLabel: string,
  maxLength: number,
): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) {
    throw new ConvexError(
      `${fieldLabel} wajib diisi (maksimum ${maxLength} karakter).`,
    );
  }
  return trimmed;
}

export function cleanOptionalText(
  value: string | undefined,
  maxLength: number,
): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLength);
}

export function sanitizeUserPublic(user: Doc<"users">) {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    province: user.province,
    city: user.city,
    district: user.district,
    lat: user.lat,
    lng: user.lng,
    whatsapp: user.whatsapp,
    avatarUrl: user.avatarUrl,
    onboarded: user.onboarded,
    emailVerified: Boolean(user.emailVerified),
    emailVerifiedAt: user.emailVerifiedAt ?? null,
    buyerType: user.buyerType,
    address: user.address,
    businessName: user.businessName,
    buyerInterests: user.buyerInterests ?? [],
    isDemoAccount: Boolean(user.isDemoAccount),
    createdAt: user.createdAt,
  };
}

export async function resolveSession(
  ctx: QueryCtx | MutationCtx,
  sessionToken?: string | null,
): Promise<{ user: Doc<"users">; session: Doc<"sessions"> } | null> {
  if (!sessionToken || sessionToken.trim().length < 16) return null;
  const tokenHash = await sha256Hex(sessionToken.trim());
  const session = await ctx.db
    .query("sessions")
    .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
    .unique();

  if (!session || session.revokedAt || session.expiresAt <= Date.now()) {
    return null;
  }

  const user = await ctx.db.get("users", session.userId);
  if (!user || user.status !== "active") {
    return null;
  }

  return { user, session };
}

export async function requireAuth(
  ctx: QueryCtx | MutationCtx,
  sessionToken?: string | null,
): Promise<{ user: Doc<"users">; session: Doc<"sessions"> }> {
  const resolved = await resolveSession(ctx, sessionToken);
  if (!resolved) {
    throw new ConvexError("Sesi tidak valid atau telah berakhir. Silakan masuk kembali.");
  }
  return resolved;
}

export async function requireRole(
  ctx: QueryCtx | MutationCtx,
  sessionToken: string | null | undefined,
  allowedRoles: readonly Doc<"users">["role"][],
): Promise<{ user: Doc<"users">; session: Doc<"sessions"> }> {
  const resolved = await requireAuth(ctx, sessionToken);
  if (!allowedRoles.includes(resolved.user.role)) {
    throw new ConvexError("Anda tidak memiliki izin untuk aksi ini.");
  }
  return resolved;
}

export function requireVerifiedEmail(user: Doc<"users">): void {
  if (user.role === "admin" || user.emailVerified === true) {
    return;
  }
  throw new ConvexError(
    "Email Anda belum terverifikasi. Selesaikan verifikasi email di halaman Verifikasi Email sebelum menggunakan fitur ini.",
  );
}

export function resolveSellerVerificationStatus(
  profile: Doc<"sellerProfiles"> | null | undefined,
): "none" | "menunggu_verifikasi" | "disetujui" | "ditolak" {
  if (!profile) return "none";
  if (profile.verificationStatus) return profile.verificationStatus;
  return profile.verifiedBadge ? "disetujui" : "menunggu_verifikasi";
}

export async function requireVerifiedSeller(
  ctx: QueryCtx | MutationCtx,
  sessionToken: string | null | undefined,
): Promise<{ user: Doc<"users">; session: Doc<"sessions"> }> {
  const resolved = await requireRole(ctx, sessionToken, ["seller", "admin"]);
  if (resolved.user.role === "seller") {
    if (!resolved.session.sellerVerifiedAt) {
      throw new ConvexError(
        "Verifikasi ulang kata sandi penjual diperlukan sebelum mengubah data toko atau listing.",
      );
    }
    const profile = await ctx.db
      .query("sellerProfiles")
      .withIndex("by_user", (q) => q.eq("userId", resolved.user._id))
      .unique();
    if (
      profile &&
      (profile.verificationStatus === "menunggu_verifikasi" ||
        profile.verificationStatus === "ditolak")
    ) {
      throw new ConvexError(
        "Akun penjual Anda belum disetujui oleh admin. Tunggu hasil peninjauan admin terlebih dahulu.",
      );
    }
  }
  return resolved;
}
