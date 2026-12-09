"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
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
  "w-full rounded-lg border border-zinc-500 bg-background px-3 py-2 text-sm text-foreground dark:border-zinc-400";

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
    <main lang="id" className="mx-auto my-8 w-full max-w-md px-4 sm:my-12">
      <section className="space-y-5 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/"
                className="text-sm font-semibold text-zinc-700 underline underline-offset-4 hover:text-foreground dark:text-zinc-300 dark:hover:text-foreground"
              >
                Beranda SABER
              </Link>
              <Link
                href="/buyer/marketplace"
                className="text-sm font-medium text-zinc-600 underline underline-offset-4 hover:text-foreground dark:text-zinc-400 dark:hover:text-foreground"
              >
                Katalog
              </Link>
            </div>
            {isMock && <Badge tone="warning">DEMO / MOCK DATA</Badge>}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Login Pembeli (Buyer)</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Setiap pengguna masuk ke area Pembeli terlebih dahulu. Untuk mendaftar atau berpindah ke mode Penjual (UMKM), lakukan verifikasi ulang akun dari area Pembeli.
          </p>
        </div>

        {reason && !sessionUser && (
          <p
            role="status"
            className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            {authPromptReasonMessages[reason]}
          </p>
        )}

        {sessionUser && (
          <div className="space-y-2.5 rounded-lg border border-zinc-300 bg-zinc-50 p-3.5 text-sm dark:border-zinc-700 dark:bg-zinc-900">
            <p>
              Anda sedang masuk sebagai <strong>{sessionUser.name}</strong> ({roleLabels[sessionUser.role]}).
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                href={targetRouteAfterLogin(sessionUser, nextPath)}
                className="inline-flex min-h-9 items-center rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background"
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
                  className="inline-flex min-h-9 items-center rounded-md border border-zinc-500 px-3 py-1.5 text-xs font-medium dark:border-zinc-400"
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
                className="inline-flex min-h-9 items-center rounded-md border border-zinc-500 px-3 py-1.5 text-xs font-medium dark:border-zinc-400"
              >
                Keluar
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1 text-sm font-medium">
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

          <div className="space-y-1 text-sm font-medium">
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
                className="shrink-0 rounded-lg border border-zinc-500 px-3 py-2 text-xs font-medium dark:border-zinc-400"
              >
                {showPassword ? "Sembunyikan" : "Lihat"}
              </button>
            </div>
          </div>

          {error && <ErrorState error={error} />}

          <button
            type="submit"
            disabled={submitting}
            className="min-h-11 w-full rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background disabled:opacity-50"
          >
            {submitting ? "Memproses login..." : "Login sebagai Pembeli"}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-4 text-sm dark:border-zinc-800">
          <Link
            href={buildAuthHref("/register/buyer", nextPath, reason)}
            className="font-medium underline underline-offset-4"
          >
            Sign Up Pembeli Baru
          </Link>
          <Link href="/forgot-password" className="text-zinc-600 underline underline-offset-4 dark:text-zinc-400">
            Lupa Password
          </Link>
        </div>

        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          Pengelola atau moderator platform?{" "}
          <Link href="/admin/login" className="font-medium underline underline-offset-4">
            Masuk Admin
          </Link>
          .
        </p>

        {isMock && (
          <section className="space-y-2 border-t border-dashed border-zinc-300 pt-4 dark:border-zinc-700">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
              Akun Fixture Demo (Dev Only)
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Semua akun masuk ke area Pembeli terlebih dahulu. Kata sandi seluruh akun demo: <code className="font-mono font-semibold">demo1234</code>.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDemoLogin("buyer-1")}
                className="min-h-11 rounded-lg border border-zinc-500 px-3 py-2 text-left text-xs font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
              >
                Masuk Buyer (Belum Seller)
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDemoLogin("seller-1")}
                className="min-h-11 rounded-lg border border-zinc-500 px-3 py-2 text-left text-xs font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
              >
                Masuk Buyer + Seller (Punya Toko)
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDemoLogin("buyer-new")}
                className="min-h-11 rounded-lg border border-zinc-500 px-3 py-2 text-left text-xs font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
              >
                Masuk Buyer Baru (Onboarding)
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDemoLogin("buyer-luar-kota")}
                className="min-h-11 rounded-lg border border-zinc-500 px-3 py-2 text-left text-xs font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
              >
                Masuk Buyer Luar Kota (Uji Kurir)
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDemoLogin("buyer-suspended")}
                className="min-h-11 rounded-lg border border-zinc-500 px-3 py-2 text-left text-xs font-medium hover:bg-zinc-100 sm:col-span-2 dark:border-zinc-400 dark:hover:bg-zinc-800"
              >
                Uji Akun Ditangguhkan
              </button>
            </div>
          </section>
        )}
      </section>
    </main>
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
