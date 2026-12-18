import type { Id } from "../../../../convex/_generated/dataModel";
import {
  AppServiceError,
  cleanBackendErrorMessage,
  type AuthDeliveryNotice,
  type CheckoutDraftVM,
} from "../../../types/domain";

const LEGACY_SESSION_TOKEN_KEY = "saber.convex.session.v1";
export const SELLER_VERIFIED_USER_KEY = "saber.convex.seller_verified.v1";
const AUTH_NOTICE_KEY = "saber.convex.auth_notice.v1";
const CHECKOUT_STORAGE_PREFIX = "saber.convex.checkout.v1:";

export function hasConvexBackend(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_CONVEX_URL?.trim());
}

function unavailable(operation: string): never {
  throw new AppServiceError(
    "UNAVAILABLE",
    `Operasi ${operation} membutuhkan NEXT_PUBLIC_CONVEX_URL yang terkonfigurasi.`,
  );
}

export function requireBackendConfigured(operation: string): void {
  if (!hasConvexBackend() || typeof window === "undefined") {
    unavailable(operation);
  }
}

export function wrapConvexError(error: unknown): never {
  if (error instanceof AppServiceError) throw error;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const message = cleanBackendErrorMessage(rawMessage);
  const lower = message.toLowerCase();

  if (
    lower.includes("sesi tidak valid") ||
    lower.includes("email atau kata sandi salah") ||
    lower.includes("kata sandi akun tidak sesuai") ||
    lower.includes("silakan masuk")
  ) {
    throw new AppServiceError("UNAUTHENTICATED", message);
  }
  if (
    lower.includes("ditangguhkan") ||
    lower.includes("tidak memiliki izin") ||
    lower.includes("tidak berhak") ||
    lower.includes("tidak dapat menjadi") ||
    lower.includes("bukan akun admin")
  ) {
    throw new AppServiceError("FORBIDDEN", message);
  }
  if (lower.includes("sudah terdaftar")) {
    throw new AppServiceError("CONFLICT", message);
  }
  if (lower.includes("stok tidak mencukupi") || lower.includes("habis")) {
    throw new AppServiceError("OUT_OF_STOCK", message);
  }
  if (lower.includes("kedaluwarsa") || lower.includes("masa tayang")) {
    throw new AppServiceError("EXPIRED", message);
  }
  if (lower.includes("diblokir") || lower.includes("terlarang")) {
    throw new AppServiceError("POLICY_BLOCKED", message);
  }
  if (lower.includes("tidak ditemukan")) {
    throw new AppServiceError("NOT_FOUND", message);
  }
  if (
    lower.includes("wajib") ||
    lower.includes("tidak valid") ||
    lower.includes("minimal") ||
    lower.includes("harus") ||
    lower.includes("salah") ||
    lower.includes("tunggu")
  ) {
    throw new AppServiceError("VALIDATION", message);
  }
  throw new AppServiceError("UNKNOWN", message);
}

export async function invokeBackend<T>(
  fn: string,
  args: Record<string, unknown> = {},
  extra?: { requireAdmin?: boolean },
): Promise<T> {
  requireBackendConfigured(fn);
  let res: Response;
  try {
    res = await fetch("/api/convex", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fn,
        args,
        ...(extra?.requireAdmin ? { requireAdmin: true } : {}),
      }),
    });
  } catch {
    throw new AppServiceError(
      "NETWORK",
      "Gagal terhubung ke server SABER. Periksa koneksi internet Anda.",
    );
  }

  const payload = (await res.json().catch(() => null)) as
    | { ok: true; data: T }
    | { ok: false; message?: string }
    | null;

  if (!res.ok || !payload || !payload.ok) {
    const message =
      (payload && !payload.ok && payload.message) ||
      "Terjadi kesalahan saat menghubungi server SABER.";
    if (res.status === 401) throw new AppServiceError("UNAUTHENTICATED", message);
    if (res.status === 403) throw new AppServiceError("FORBIDDEN", message);
    if (res.status === 404) throw new AppServiceError("NOT_FOUND", message);
    if (res.status === 503) throw new AppServiceError("UNAVAILABLE", message);
    wrapConvexError(new Error(message));
  }

  return payload.data;
}

export function unauthenticated(message = "Silakan masuk terlebih dahulu."): never {
  throw new AppServiceError("UNAUTHENTICATED", message);
}

function readLocal(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    try {
      if (value === null) {
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, value);
      }
    } catch {
      // Ignore restricted storage contexts.
    }
  }
}

export function readSessionOnly(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeSessionOnly(key: string, value: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (value === null) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage failures.
  }
}

export function scrubLegacySessionToken() {
  writeLocal(LEGACY_SESSION_TOKEN_KEY, null);
}

export function getStoredRealSellerVerifiedUserId(): string | null {
  return readSessionOnly(SELLER_VERIFIED_USER_KEY);
}

export function clearRealSessionStorage() {
  scrubLegacySessionToken();
  writeSessionOnly(SELLER_VERIFIED_USER_KEY, null);
  writeSessionOnly(AUTH_NOTICE_KEY, null);
}

export function setAuthNotice(notice: AuthDeliveryNotice | null) {
  if (!notice) {
    writeSessionOnly(AUTH_NOTICE_KEY, null);
    return;
  }
  writeSessionOnly(AUTH_NOTICE_KEY, JSON.stringify(notice));
}

export function getAuthNotice(): AuthDeliveryNotice | null {
  const raw = readSessionOnly(AUTH_NOTICE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthDeliveryNotice;
  } catch {
    return null;
  }
}

export function readCheckoutDrafts(userId: string): Record<string, CheckoutDraftVM> {
  const raw = readLocal(`${CHECKOUT_STORAGE_PREFIX}${userId}`);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, CheckoutDraftVM>;
  } catch {
    return {};
  }
}

export function writeCheckoutDrafts(
  userId: string,
  drafts: Record<string, CheckoutDraftVM>,
) {
  writeLocal(`${CHECKOUT_STORAGE_PREFIX}${userId}`, JSON.stringify(drafts));
}

const storageIdByPhotoUrl = new Map<string, Id<"_storage">>();

export function rememberListingStoragePhotos(
  photos?: Array<{ url: string; storageId?: string }>,
) {
  if (!photos) return;
  for (const entry of photos) {
    if (entry.url && entry.storageId) {
      storageIdByPhotoUrl.set(entry.url, entry.storageId as Id<"_storage">);
    }
  }
}

function isConvexStorageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return host.endsWith(".convex.cloud") || host.endsWith(".convex.site");
  } catch {
    return false;
  }
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    dataUrl.trim(),
  );
  if (!match) {
    throw new AppServiceError(
      "VALIDATION",
      "Format data gambar tidak valid. Gunakan file JPEG, PNG, atau WebP.",
    );
  }
  const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const base64 = match[2].replace(/\s+/g, "");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export async function uploadDataUrlImagesToConvex(
  imageUrls: string[],
): Promise<{ photoIds: Id<"_storage">[]; photoUrls: string[] }> {
  const photoIds: Id<"_storage">[] = [];
  const photoUrls: string[] = [];

  for (const url of imageUrls.slice(0, 4)) {
    if (url.startsWith("data:image/svg+xml")) {
      continue;
    }
    if (!url.startsWith("data:image/")) {
      const existingStorageId = storageIdByPhotoUrl.get(url);
      if (existingStorageId) {
        if (!photoIds.includes(existingStorageId)) {
          photoIds.push(existingStorageId);
        }
        continue;
      }
      if (url.startsWith("https://") && !isConvexStorageUrl(url)) {
        photoUrls.push(url);
      }
      continue;
    }
    const blob = dataUrlToBlob(url);
    const { uploadUrl } = await invokeBackend<{ uploadUrl: string }>("files.generateUploadUrl");
    let uploadRes: Response;
    try {
      uploadRes = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": blob.type || "image/jpeg" },
        body: blob,
      });
    } catch {
      throw new AppServiceError(
        "NETWORK",
        "Gagal mengunggah foto bahan ke storage server. Periksa koneksi internet Anda lalu coba lagi.",
      );
    }
    if (!uploadRes.ok) {
      throw new AppServiceError(
        "UNAVAILABLE",
        "Gagal mengunggah foto bahan ke storage server. Coba unggah ulang.",
      );
    }
    const json = (await uploadRes.json()) as { storageId?: string };
    if (!json.storageId) {
      throw new AppServiceError(
        "UNAVAILABLE",
        "Respons storage foto tidak valid. Coba unggah ulang.",
      );
    }
    await invokeBackend("files.confirmUpload", { storageId: json.storageId });
    photoIds.push(json.storageId as Id<"_storage">);
  }

  return { photoIds, photoUrls };
}

export async function uploadAvatarDataUrlIfNeeded(
  avatarUrl?: string,
): Promise<string | undefined> {
  if (!avatarUrl) return avatarUrl;
  const trimmed = avatarUrl.trim();
  if (!trimmed.startsWith("data:image/") || trimmed.startsWith("data:image/svg+xml")) {
    return trimmed;
  }

  const blob = dataUrlToBlob(trimmed);
  const { uploadUrl } = await invokeBackend<{ uploadUrl: string }>("files.generateUploadUrl");
  let uploadRes: Response;
  try {
    uploadRes = await fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": blob.type || "image/jpeg" },
      body: blob,
    });
  } catch {
    throw new AppServiceError(
      "NETWORK",
      "Gagal mengunggah foto profil ke storage server. Periksa koneksi internet Anda lalu coba lagi.",
    );
  }
  if (!uploadRes.ok) {
    throw new AppServiceError(
      "UNAVAILABLE",
      "Gagal mengunggah foto profil ke storage server. Coba unggah ulang.",
    );
  }
  const json = (await uploadRes.json()) as { storageId?: string };
  if (!json.storageId) {
    throw new AppServiceError(
      "UNAVAILABLE",
      "Respons storage foto profil tidak valid. Coba unggah ulang.",
    );
  }
  const confirmed = await invokeBackend<{ storageId: string; url?: string | null }>(
    "files.confirmUpload",
    { storageId: json.storageId },
  );
  if (confirmed.url) {
    return confirmed.url;
  }
  if (trimmed.length <= 95_000) {
    return trimmed;
  }
  throw new AppServiceError(
    "VALIDATION",
    "Ukuran foto profil terlalu besar. Gunakan gambar lebih kecil (maksimal ~70 KB) atau coba lagi setelah backend diperbarui.",
  );
}
