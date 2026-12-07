import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

const PBKDF2_ITERATIONS = 100_000;
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 hari
export const EMAIL_VERIFICATION_TTL_MS = 15 * 60 * 1000; // 15 menit
export const EMAIL_RESEND_COOLDOWN_MS = 60 * 1000; // 60 detik
export const EMAIL_MAX_ATTEMPTS = 5;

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
  if (typeof password !== "string" || password.length < 6 || password.length > 128) {
    throw new ConvexError("Kata sandi harus terdiri dari 6 hingga 128 karakter.");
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
