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
import { useApp } from "@/providers/app-provider";
import { AppServiceError, toServiceError, type ServiceError } from "@/types/domain";

const inputClass =
  "min-h-11 w-full rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-sm text-[#24231d] placeholder:text-[#89877f] focus:border-[#807d4a] focus:outline-none";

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
    <AuthCardShell
      topBadge={
        <>
          <Badge tone="neutral">Pendaftaran Pembeli</Badge>
          {isMock && <Badge tone="warning">Mode Demo</Badge>}
        </>
      }
    >
      <div className="space-y-1.5">
        <h1 className="font-[family-name:var(--font-montserrat)] text-2xl font-bold tracking-tight text-[#24231d]">
          Daftar Akun Pembeli
        </h1>
        <p className="text-sm leading-relaxed text-[#5c5a52]">
          Setiap akun SABER dimulai sebagai Pembeli. Setelah masuk ke area Pembeli, Anda dapat memverifikasi akun dan mengisi data toko untuk menjadi Penjual kapan saja.
        </p>
      </div>

      {reason && (
        <p
          role="status"
          className="rounded-xl border border-[#d4be74] bg-[#fbf7e8] p-3.5 text-xs text-[#80651f]"
        >
          {authPromptReasonMessages[reason]}
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
          <span>Nama lengkap *</span>
          <input
            type="text"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={inputClass}
          />
        </label>

        <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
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

        <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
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

        <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
          <span>Kata sandi (min. 8 karakter) *</span>
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />
        </label>

        <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
          <span>Konfirmasi kata sandi *</span>
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            className={inputClass}
          />
        </label>

        <label className="flex items-start gap-2.5 text-sm text-[#45433b]">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(event) => setAcceptedTerms(event.target.checked)}
            className="mt-1 accent-[#807d4a]"
          />
          <span>
            Saya menyetujui ketentuan penggunaan platform dan memahami verifikasi material mengikuti kebijakan platform.
          </span>
        </label>

        {error && <ErrorState error={error} />}

        <div className="flex flex-col gap-2.5 pt-1">
          <button
            type="submit"
            disabled={submitting}
            className="min-h-11 w-full rounded-xl bg-[#807d4a] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e] disabled:opacity-50"
          >
            {submitting ? "Mendaftarkan akun..." : "Daftar sebagai Pembeli"}
          </button>
          <Link
            href={buildAuthHref("/login", nextPath, reason)}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-center text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
          >
            Sudah punya akun? Masuk
          </Link>
        </div>
      </form>
    </AuthCardShell>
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
