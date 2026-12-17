"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { Badge, ErrorState, LoadingState } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError } from "@/types/domain";

const inputClass =
  "w-full rounded-lg border border-zinc-500 bg-background px-3 py-2 text-sm text-foreground dark:border-zinc-400";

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
    <main lang="id" className="mx-auto my-8 w-full max-w-md px-4 sm:my-12">
      <section className="space-y-5 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/"
              className="text-sm font-semibold text-zinc-700 underline underline-offset-4 hover:text-foreground dark:text-zinc-300 dark:hover:text-foreground"
            >
              Beranda SABER
            </Link>
            <Badge tone={done ? "success" : "info"}>
              {done ? "Kata Sandi Diperbarui" : "Atur Ulang Kata Sandi"}
            </Badge>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Buat Kata Sandi Baru</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {tokenFromUrl
              ? "Tautan verifikasi terdeteksi. Masukkan kata sandi baru untuk akun SABER Anda."
              : "Masukkan email terdaftar, kode OTP 6 digit dari email, dan kata sandi baru Anda."}
          </p>
        </div>

        {done ? (
          <div className="space-y-4">
            <p
              role="status"
              className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              Kata sandi Anda telah diperbarui dan sesi lama sudah dicabut. Silakan masuk kembali dengan kata sandi baru.
            </p>
            <button
              type="button"
              onClick={() => router.push("/login")}
              className="min-h-11 w-full rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background"
            >
              Masuk Sekarang
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {!tokenFromUrl && (
              <>
                <label className="block space-y-1 text-sm font-medium">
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

                <label className="block space-y-1 text-sm font-medium">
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

            <label className="block space-y-1 text-sm font-medium">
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

            <label className="block space-y-1 text-sm font-medium">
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

            <div className="flex flex-col gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="min-h-11 w-full rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background disabled:opacity-50"
              >
                {submitting ? "Menyimpan kata sandi..." : "Simpan Kata Sandi Baru"}
              </button>
              <Link
                href="/login"
                className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium dark:border-zinc-400"
              >
                Kembali ke Login
              </Link>
            </div>
          </form>
        )}
      </section>
    </main>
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
