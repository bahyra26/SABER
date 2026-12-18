"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { Badge, ErrorState, LoadingState } from "@/components/shared/ui-states";
import {
  authPromptReasonMessages,
  buildAuthHref,
  parseAuthReason,
  sanitizeNextPath,
} from "@/lib/utils/auth-redirect";
import { roleLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError, type UserVM } from "@/types/domain";

const inputClass =
  "min-h-11 w-full rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-sm text-[#24231d] placeholder:text-[#89877f] focus:border-[#807d4a] focus:outline-none";

function targetRouteAfterLogin(user: UserVM, nextPath: string | null): string {
  if (user.role === "admin") return "/admin/dashboard";
  const buyerDone =
    user.buyerProfileCompleted ?? (user.role === "seller" ? true : user.profileCompleted);
  if (buyerDone) return nextPath ?? "/buyer/marketplace";
  return nextPath
    ? `/buyer/onboarding?next=${encodeURIComponent(nextPath)}`
    : "/buyer/onboarding";
}

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));
  const reason = parseAuthReason(searchParams.get("reason"));
  const { api, hydrated, isMock, sessionUser, sellerSessionVerified } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);

  if (!hydrated) {
    return (
      <main lang="id" className="mx-auto my-12 w-full max-w-md px-4">
        <LoadingState message="Memeriksa sesi pengguna..." />
      </main>
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const user = await api.auth.signIn(email, password, "buyer");
      router.push(targetRouteAfterLogin(user, nextPath));
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoLogin(userId: string) {
    if (!isMock || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const user = await api.auth.signInDemo(userId);
      router.push(targetRouteAfterLogin(user, nextPath));
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCardShell
      topBadge={
        <>
          <Badge tone="neutral">Akun SABER</Badge>
          {isMock && <Badge tone="warning">Mode Demo</Badge>}
        </>
      }
    >
      <div className="space-y-1.5">
        <h1 className="font-[family-name:var(--font-montserrat)] text-2xl font-bold tracking-tight text-[#24231d]">
          Masuk ke SABER
        </h1>
        <p className="text-sm leading-relaxed text-[#5c5a52]">
          Setiap pengguna masuk ke area Pembeli terlebih dahulu. Untuk mendaftar atau berpindah ke mode Penjual (UMKM), lakukan verifikasi ulang akun dari area Pembeli.
        </p>
      </div>

      {reason && !sessionUser && (
        <p
          role="status"
          className="rounded-xl border border-[#d4be74] bg-[#fbf7e8] p-3.5 text-xs text-[#80651f]"
        >
          {authPromptReasonMessages[reason]}
        </p>
      )}

      {sessionUser && (
        <div className="space-y-2.5 rounded-2xl border border-[#e5e2d7] bg-[#fbf7e8] p-4 text-sm">
          <p>
            Anda sedang masuk sebagai <strong>{sessionUser.name}</strong> ({roleLabels[sessionUser.role]}).
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href={targetRouteAfterLogin(sessionUser, nextPath)}
              className="inline-flex min-h-9 items-center rounded-xl bg-[#807d4a] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
            >
              {sessionUser.role === "admin" ? "Ke Area Admin" : "Ke Area Pembeli"}
            </Link>
            {sessionUser.role !== "admin" && (
              <Link
                href={
                  sessionUser.role === "seller" && sellerSessionVerified
                    ? "/seller/dashboard"
                    : "/register/seller"
                }
                className="inline-flex min-h-9 items-center rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
              >
                {sessionUser.role === "seller"
                  ? sellerSessionVerified
                    ? "Ke Area Penjual"
                    : "Masuk Mode Penjual"
                  : "Jadi Penjual"}
              </Link>
            )}
            <button
              type="button"
              onClick={() => void api.auth.signOut()}
              className="inline-flex min-h-9 items-center rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#5c5a52] transition-colors hover:bg-[#f1f0ea]"
            >
              Keluar
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
          <span>Email *</span>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="nama@contoh.id"
            className={inputClass}
          />
        </label>

        <div className="space-y-1.5 text-sm font-medium text-[#24231d]">
          <label htmlFor="login-password" className="block">
            Kata sandi *
          </label>
          <div className="flex gap-2">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={inputClass}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="shrink-0 rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-xs font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
            >
              {showPassword ? "Sembunyikan" : "Lihat"}
            </button>
          </div>
        </div>

        {error && <ErrorState error={error} />}

        <button
          type="submit"
          disabled={submitting}
          className="min-h-11 w-full rounded-xl bg-[#807d4a] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e] disabled:opacity-50"
        >
          {submitting ? "Memproses login..." : "Masuk sebagai Pembeli"}
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e2d7] pt-4 text-sm">
        <Link
          href={buildAuthHref("/register/buyer", nextPath, reason)}
          className="font-semibold text-[#807d4a] underline underline-offset-4 hover:text-[#6e6b3e]"
        >
          Daftar Pembeli Baru
        </Link>
        <Link href="/forgot-password" className="text-[#5c5a52] underline underline-offset-4 hover:text-[#24231d]">
          Lupa Kata Sandi
        </Link>
      </div>

      <p className="text-xs text-[#5c5a52]">
        Pengelola atau moderator platform?{" "}
        <Link href="/admin/login" className="font-semibold text-[#24231d] underline underline-offset-4 hover:text-[#807d4a]">
          Masuk Admin
        </Link>
        .
      </p>

      {isMock && (
        <section className="space-y-2 border-t border-dashed border-[#d4d0c3] pt-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[#5c5a52]">
            Akun Fixture Demo (Dev Only)
          </h2>
          <p className="text-xs text-[#5c5a52]">
            Semua akun masuk ke area Pembeli terlebih dahulu. Kata sandi seluruh akun demo: <code className="font-mono font-semibold">demo1234</code>.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleDemoLogin("buyer-1")}
              className="min-h-11 rounded-xl border border-[#c9c7bf] bg-[#fbf7e8] px-3 py-2 text-left text-xs font-medium text-[#24231d] hover:bg-[#e9e8d9]"
            >
              Masuk Buyer (Belum Seller)
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleDemoLogin("seller-1")}
              className="min-h-11 rounded-xl border border-[#c9c7bf] bg-[#fbf7e8] px-3 py-2 text-left text-xs font-medium text-[#24231d] hover:bg-[#e9e8d9]"
            >
              Masuk Buyer + Seller (Punya Toko)
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleDemoLogin("buyer-new")}
              className="min-h-11 rounded-xl border border-[#c9c7bf] bg-[#fbf7e8] px-3 py-2 text-left text-xs font-medium text-[#24231d] hover:bg-[#e9e8d9]"
            >
              Masuk Buyer Baru (Onboarding)
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleDemoLogin("buyer-luar-kota")}
              className="min-h-11 rounded-xl border border-[#c9c7bf] bg-[#fbf7e8] px-3 py-2 text-left text-xs font-medium text-[#24231d] hover:bg-[#e9e8d9]"
            >
              Masuk Buyer Luar Kota (Uji Kurir)
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleDemoLogin("buyer-suspended")}
              className="min-h-11 rounded-xl border border-[#c9c7bf] bg-[#fbf7e8] px-3 py-2 text-left text-xs font-medium text-[#24231d] hover:bg-[#e9e8d9] sm:col-span-2"
            >
              Uji Akun Ditangguhkan
            </button>
          </div>
        </section>
      )}
    </AuthCardShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main lang="id" className="mx-auto my-12 w-full max-w-md px-4">
          <LoadingState message="Memuat halaman login..." />
        </main>
      }
    >
      <LoginPageContent />
    </Suspense>
  );
}
