"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { Badge, ErrorState, LoadingState } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError } from "@/types/domain";

const inputClass =
  "min-h-11 w-full rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-sm text-[#24231d] placeholder:text-[#89877f] focus:border-[#807d4a] focus:outline-none";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { api } = useApp();

  const tokenFromUrl = searchParams.get("token")?.trim() ?? "";
  const emailFromUrl = searchParams.get("email")?.trim() ?? "";

  const [email, setEmail] = useState(emailFromUrl);
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (newPassword.length < 8) {
      setError({ code: "VALIDATION", message: "Kata sandi baru minimal 8 karakter." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setError({ code: "VALIDATION", message: "Konfirmasi kata sandi baru tidak sama." });
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.auth.confirmPasswordReset({
        token: tokenFromUrl || undefined,
        email: tokenFromUrl ? undefined : email.trim(),
        code: tokenFromUrl ? undefined : code.trim(),
        newPassword,
      });
      setDone(true);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCardShell
      topBadge={
        <Badge tone={done ? "success" : "info"}>
          {done ? "Kata Sandi Diperbarui" : "Atur Ulang Kata Sandi"}
        </Badge>
      }
    >
      <div className="space-y-1.5">
        <h1 className="font-[family-name:var(--font-montserrat)] text-2xl font-bold tracking-tight text-[#24231d]">
          Buat Kata Sandi Baru
        </h1>
        <p className="text-sm leading-relaxed text-[#5c5a52]">
          {tokenFromUrl
            ? "Tautan verifikasi terdeteksi. Masukkan kata sandi baru untuk akun SABER Anda."
            : "Masukkan email terdaftar, kode OTP 6 digit dari email, dan kata sandi baru Anda."}
        </p>
      </div>

      {done ? (
        <div className="space-y-4">
          <p
            role="status"
            className="rounded-xl border border-[#9cb894] bg-[#eef4ec] p-3.5 text-sm text-[#2c4c27]"
          >
            Kata sandi Anda telah diperbarui dan sesi lama sudah dicabut. Silakan masuk kembali dengan kata sandi baru.
          </p>
          <button
            type="button"
            onClick={() => router.push("/login")}
            className="min-h-11 w-full rounded-xl bg-[#807d4a] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
          >
            Masuk Sekarang
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {!tokenFromUrl && (
            <>
              <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
                <span>Email terdaftar *</span>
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
                <span>Kode OTP 6 digit *</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="123456"
                  className={`${inputClass} font-mono text-center text-lg tracking-[0.35em]`}
                />
              </label>
            </>
          )}

          <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
            <span>Kata sandi baru (min. 8 karakter) *</span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
            <span>Konfirmasi kata sandi baru *</span>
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

          {error && <ErrorState error={error} />}

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 w-full rounded-xl bg-[#807d4a] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e] disabled:opacity-50"
            >
              {submitting ? "Menyimpan kata sandi..." : "Simpan Kata Sandi Baru"}
            </button>
            <Link
              href="/login"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
            >
              Kembali ke Login
            </Link>
          </div>
        </form>
      )}
    </AuthCardShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <main lang="id" className="mx-auto my-12 w-full max-w-md px-4">
          <LoadingState message="Memuat halaman atur ulang kata sandi..." />
        </main>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
