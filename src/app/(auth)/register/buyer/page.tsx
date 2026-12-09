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
import { useApp } from "@/providers/app-provider";
import { AppServiceError, toServiceError, type ServiceError } from "@/types/domain";

const inputClass =
  "w-full rounded-lg border border-zinc-500 bg-background px-3 py-2 text-sm text-foreground dark:border-zinc-400";

function RegisterBuyerContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));
  const reason = parseAuthReason(searchParams.get("reason"));
  const { api, isMock } = useApp();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (!acceptedTerms) {
      setError({ code: "VALIDATION", message: "Anda wajib menyetujui ketentuan penggunaan SABER (Sisa Bermanfaat)." });
      return;
    }
    if (password !== confirmPassword) {
      setError({ code: "VALIDATION", message: "Konfirmasi kata sandi tidak sama." });
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.auth.signUpBuyer({ name, email, phone, password });
      const nextSuffix = nextPath ? `next=${encodeURIComponent(nextPath)}` : "";
      if (isMock) {
        router.push(nextSuffix ? `/buyer/onboarding?${nextSuffix}` : "/buyer/onboarding");
      } else {
        router.push(
          nextSuffix
            ? `/verifikasi-email?from=register&${nextSuffix}`
            : "/verifikasi-email?from=register",
        );
      }
    } catch (err) {
      const normalized =
        err instanceof AppServiceError ? err : toServiceError(err);
      setError(normalized);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main lang="id" className="mx-auto my-8 w-full max-w-md px-4 sm:my-12">
      <section className="space-y-5 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
        <div className="space-y-1">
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
          <h1 className="text-2xl font-semibold tracking-tight">Sign Up Pembeli (Buyer)</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Setiap akun SABER dimulai sebagai Pembeli. Setelah masuk ke area Pembeli, Anda dapat memverifikasi akun dan mengisi data toko untuk menjadi Penjual kapan saja.
          </p>
        </div>

        {reason && (
          <p
            role="status"
            className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            {authPromptReasonMessages[reason]}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1 text-sm font-medium">
            <span>Nama lengkap *</span>
            <input
              type="text"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-sm font-medium">
            <span>Email *</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-sm font-medium">
            <span>Nomor HP / WhatsApp *</span>
            <input
              type="tel"
              required
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="0812xxxxxxxx"
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-sm font-medium">
            <span>Kata sandi (min. 6 karakter) *</span>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-sm font-medium">
            <span>Konfirmasi kata sandi *</span>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className={inputClass}
            />
          </label>

          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(event) => setAcceptedTerms(event.target.checked)}
              className="mt-1"
            />
            <span>
              Saya menyetujui ketentuan penggunaan platform dan memahami verifikasi material mengikuti kebijakan platform.
            </span>
          </label>

          {error && <ErrorState error={error} />}

          <div className="flex flex-col gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 w-full rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background disabled:opacity-50"
            >
              {submitting ? "Mendaftarkan akun..." : "Sign Up sebagai Pembeli"}
            </button>
            <Link
              href={buildAuthHref("/login", nextPath, reason)}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-zinc-500 px-4 py-2 text-center text-sm font-medium dark:border-zinc-400"
            >
              Sudah punya akun? Login
            </Link>
          </div>
        </form>
      </section>
    </main>
  );
}

export default function RegisterBuyerPage() {
  return (
    <Suspense
      fallback={
        <main lang="id" className="mx-auto my-12 w-full max-w-md px-4">
          <LoadingState message="Memuat halaman pendaftaran..." />
        </main>
      }
    >
      <RegisterBuyerContent />
    </Suspense>
  );
}
