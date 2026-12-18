export type AuthPromptReason = "buy" | "ai" | "favorite" | "report" | "account";

export const authPromptReasonMessages: Record<AuthPromptReason, string> = {
  buy: "Masuk atau daftar akun terlebih dahulu untuk menambahkan ke keranjang dan membeli bahan sisa.",
  ai: "Masuk atau daftar akun terlebih dahulu untuk menggunakan fitur AI Upcycling dan konsultasi ide olahan.",
  favorite: "Masuk atau daftar akun terlebih dahulu untuk menyimpan bahan ke daftar favorit.",
  report: "Masuk atau daftar akun terlebih dahulu untuk melaporkan material.",
  account: "Masuk atau daftar akun terlebih dahulu untuk mengakses halaman akun pembeli.",
};

export function sanitizeNextPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return null;
  }
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  if (trimmed === "/buyer/onboarding" || trimmed.startsWith("/buyer/onboarding?")) {
    return null;
  }
  if (
    trimmed === "/buyer/marketplace" ||
    trimmed.startsWith("/buyer/") ||
    trimmed === "/upcycling" ||
    trimmed.startsWith("/upcycling?") ||
    trimmed === "/dampak" ||
    trimmed.startsWith("/dampak?")
  ) {
    return trimmed;
  }
  return null;
}

export function parseAuthReason(raw: string | null | undefined): AuthPromptReason | null {
  if (
    raw === "buy" ||
    raw === "ai" ||
    raw === "favorite" ||
    raw === "report" ||
    raw === "account"
  ) {
    return raw;
  }
  return null;
}

export function buildAuthHref(
  base: "/login" | "/register/buyer",
  nextPath?: string | null,
  reason?: AuthPromptReason | null,
): string {
  const params = new URLSearchParams();
  const safeNext = sanitizeNextPath(nextPath);
  if (safeNext) params.set("next", safeNext);
  if (reason) params.set("reason", reason);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}
